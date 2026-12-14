import { Hono } from 'hono';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { transaction } from './db.js';
import { EventError, requireLockedEventAdmin, versionInput } from './event-domain.js';
import { requireAdmin } from './event-users.js';
import type { AppEnv } from './types.js';

const noStore = { 'Cache-Control': 'no-store' };
const teamText = (max: number, required = false) => z.string().trim().min(required ? 1 : 0).max(max)
  .refine(value => !/[\u0000\p{Cs}]/u.test(value), '사용할 수 없는 문자가 포함되어 있습니다.');
const applicationUrl = z.string().trim().max(2000).refine(value => {
  if (!/^https:\/\//i.test(value) || /[\s\\\p{Cc}\p{Cs}]/u.test(value)) return false;
  try {
    const url = new URL(value);
    return !url.username && !url.password;
  } catch { return false; }
}, '신청 링크는 HTTPS 주소로 입력해 주세요.');
const teamInput = z.strictObject({
  description: teamText(4000),
  subteams: z.array(z.tuple([teamText(120, true), teamText(1500)])).max(20),
  applicationUrl: applicationUrl.nullable(),
  photoIds: z.array(z.uuid()).max(5).refine(ids => new Set(ids).size === ids.length, '같은 사진을 중복 등록할 수 없습니다.'),
  expectedVersion: versionInput,
});

type TeamRow = {
  id: string; name: string; description: string; subteams: [string, string][];
  application_url: string | null; version: number;
  photos: { id: string; key: string; altText: string }[];
};

async function teams(db: Pool | PoolClient, mediaBase: string, id: string | null = null) {
  const result = await db.query<TeamRow>(`SELECT t.id,t.name,t.description,t.subteams,t.application_url,t.version,
    COALESCE((SELECT jsonb_agg(jsonb_build_object('id',m.id,'key',m.object_key,'altText',m.alt_text) ORDER BY p.position)
      FROM ministry_team_photos p JOIN media_assets m ON m.id=p.media_id WHERE p.team_id=t.id),'[]'::jsonb) AS photos
    FROM ministry_teams t WHERE ($1::text IS NULL OR t.id=$1) ORDER BY t.position`, [id]);
  return result.rows.map(team => ({
    id: team.id, name: team.name, description: team.description, subteams: team.subteams,
    applicationUrl: team.application_url, version: team.version,
    photos: team.photos.map(({ id, key, altText }) => ({ id, url: `${mediaBase}/${key}`, altText })),
  }));
}

export const ministryRoutes = new Hono<AppEnv>();
ministryRoutes.get('/ministries', async c => c.json({
  teams: await teams(c.get('pool'), c.env.PUBLIC_MEDIA_BASE_URL.replace(/\/$/, '')),
}, 200, noStore));

ministryRoutes.put('/admin/ministries/:id', async c => {
  const actor = await requireAdmin(c);
  const id = z.string().regex(/^[a-z-]{1,40}$/).parse(c.req.param('id'));
  const input = teamInput.parse(await c.req.json());
  const team = await transaction(c.get('pool'), async client => {
    await requireLockedEventAdmin(client, actor);
    const row = (await client.query<{ version: number }>('SELECT version FROM ministry_teams WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!row) throw new EventError(404, 'NOT_FOUND', '팀을 찾을 수 없습니다.');
    if (row.version !== input.expectedVersion) throw new EventError(409, 'MINISTRY_CHANGED', '다른 관리자가 저장했습니다. 팀 사역 내용을 다시 불러와 주세요.');

    const media = await client.query('SELECT id FROM media_assets WHERE id=ANY($1::uuid[]) FOR KEY SHARE', [input.photoIds]);
    if (media.rowCount !== input.photoIds.length) throw new EventError(422, 'INVALID_MEDIA', '저장할 사진을 찾을 수 없습니다.');
    await client.query(`UPDATE ministry_teams SET description=$2,subteams=$3::jsonb,application_url=$4,
      version=version+1 WHERE id=$1`, [id, input.description, JSON.stringify(input.subteams), input.applicationUrl]);
    await client.query('DELETE FROM ministry_team_photos WHERE team_id=$1', [id]);
    await client.query(`INSERT INTO ministry_team_photos (team_id,position,media_id)
      SELECT $1,position,media_id FROM unnest($2::uuid[]) WITH ORDINALITY AS photo(media_id,position)`, [id, input.photoIds]);
    return (await teams(client, c.env.PUBLIC_MEDIA_BASE_URL.replace(/\/$/, ''), id))[0];
  });
  return c.json({ team }, 200, noStore);
});
