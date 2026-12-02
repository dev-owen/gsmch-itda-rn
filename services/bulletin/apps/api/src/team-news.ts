import { Buffer } from 'node:buffer';
import { Hono, type Context } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { Pool, PoolClient } from 'pg';
import { z } from 'zod';
import { transaction } from './db.js';
import { ensureActiveMember, EventError, iso, lockMembers, versionInput } from './event-domain.js';
import { requireGoogleMember, type AppMember } from './event-users.js';
import { MAX_IMAGE_BYTES, readImage } from './media.js';
import type { AppEnv } from './types.js';

const teams = ['예배', '제자', '국내선교', '해외선교', '중보기도', '셀', '새가족', '봉사', '미디어', '믿음의 모험', '재정'] as const;
const applicationUrlError = '신청 링크는 http 또는 https 주소여야 합니다.';
const newsInput = z.object({
  title: z.string().trim().min(1, '이름을 입력해 주세요.').max(120),
  category: z.enum(teams, { error: '팀을 선택해 주세요.' }),
  description: z.string().trim().min(1, '설명을 입력해 주세요.').max(5000),
  contact: z.string().trim().min(1, '문의를 입력해 주세요.').max(200),
  applicationUrl: z.url({ protocol: /^https?$/, error: applicationUrlError }).regex(/^https?:\/\//i, applicationUrlError).max(2048).nullable(),
  startsOn: z.iso.date().nullable(),
  endsOn: z.iso.date().nullable(),
  expectedVersion: versionInput.optional(),
  removeImage: z.boolean().optional(),
}).refine(({ startsOn, endsOn }) => (!startsOn && !endsOn) || (!!startsOn && !!endsOn && startsOn <= endsOn), {
  message: '기간을 입력할 때는 시작일과 종료일을 선택해 주세요. 종료일은 시작일 이후여야 합니다.',
});

type NewsRow = {
  id: string; sequence: string; title: string; category: (typeof teams)[number]; description: string; contact: string;
  application_url: string | null; starts_on: string | null; ends_on: string | null; image_id: string | null; version: number;
  starts_at: Date | null; ends_at: Date | null;
};
const fields = `id, sequence, title, category, description, contact, application_url, starts_on::text, ends_on::text,
  starts_on::timestamp AT TIME ZONE 'Asia/Seoul' AS starts_at,
  ends_on::timestamp AT TIME ZONE 'Asia/Seoul' AS ends_at, image_id, version`;
const noStore = { 'Cache-Control': 'no-store' };

function publicView(row: NewsRow) {
  return {
    id: row.id, title: row.title, category: row.category, description: row.description, contact: row.contact,
    applicationUrl: row.application_url, startsAt: iso(row.starts_at), endsAt: iso(row.ends_at), allDay: true,
    imagePath: row.image_id ? `/v1/news/images/${row.image_id}` : null,
  };
}

function editorView(row: NewsRow) {
  return { ...publicView(row), startsOn: row.starts_on, endsOn: row.ends_on, version: row.version };
}

function checkEditorRole(role: AppMember['role']) {
  if (role !== 'admin' && role !== 'leader') {
    throw new EventError(403, 'FORBIDDEN', '관리자 또는 리더 권한이 필요합니다.');
  }
}

async function requireEditor(c: Context<AppEnv>) {
  const member = await requireGoogleMember(c);
  checkEditorRole(member.role);
  return member;
}

async function lockEditor(client: PoolClient, actor: AppMember) {
  const [row] = await lockMembers(client, [actor.userId]);
  const current = ensureActiveMember(row, actor);
  checkEditorRole(current.role);
  return current;
}

function notFound() {
  return new EventError(404, 'NOT_FOUND', '소식을 찾을 수 없습니다.');
}

function newsId(value: string) {
  if (!z.uuid().safeParse(value).success) throw notFound();
  return value;
}

async function lockNews(client: PoolClient, id: string, author: string | null, version: number) {
  const result = await client.query<{ version: number }>(
    'SELECT version FROM team_news WHERE id=$1 AND ($2::text IS NULL OR author_id=$2) FOR UPDATE', [id, author]);
  if (!result.rows[0]) throw notFound();
  if (result.rows[0].version !== version) {
    throw new EventError(409, 'NEWS_CHANGED', '소식이 변경되었어요. 최신 내용을 확인해 주세요.');
  }
}

async function newsPage(c: Context<AppEnv>, pool: Pool, author: string | null) {
  const cursor = c.req.query('cursor') ?? null;
  if (cursor !== null && (!/^[1-9]\d{0,18}$/.test(cursor) || BigInt(cursor) > 9223372036854775807n)) {
    throw new EventError(400, 'INVALID_CURSOR', '목록 위치가 올바르지 않습니다.');
  }
  const limit = z.coerce.number().int().min(1).max(100).parse(c.req.query('limit') ?? 30);
  const result = await pool.query<NewsRow>(`SELECT ${fields} FROM team_news
    WHERE ($1::bigint IS NULL OR sequence < $1) AND ($2::text IS NULL OR author_id=$2)
    ORDER BY sequence DESC LIMIT $3`, [cursor, author, limit + 1]);
  const rows = result.rows.slice(0, limit);
  return { rows, nextCursor: result.rows.length > limit ? rows.at(-1)!.sequence : null };
}

async function parseForm(c: Context<AppEnv>) {
  const form = await c.req.formData().catch(() => null);
  const metadata = form?.get('news');
  let value: unknown;
  try { value = typeof metadata === 'string' ? JSON.parse(metadata) : null; }
  catch { throw new EventError(422, 'VALIDATION_ERROR', '소식 입력 내용을 확인해 주세요.'); }
  const input = newsInput.parse(value);
  const images = form?.getAll('image') ?? [];
  if (!images.length) return { input, image: null };
  const file = images[0];
  if (images.length !== 1 || typeof file === 'string' || input.removeImage) {
    throw new EventError(422, 'INVALID_MEDIA', '이미지 한 장만 선택해 주세요.');
  }
  try {
    return { input, image: { id: crypto.randomUUID(), type: file.type, bytes: Buffer.from(await readImage(file)) } };
  } catch (error) {
    throw new EventError(422, 'INVALID_MEDIA', (error as Error).message);
  }
}

const limitForm = bodyLimit({
  maxSize: MAX_IMAGE_BYTES + 64 * 1024,
  onError: () => { throw new EventError(422, 'INVALID_MEDIA', '이미지와 소식의 크기를 확인해 주세요.'); },
});

export const newsRoutes = new Hono<AppEnv>();

newsRoutes.get('/news', async (c) => {
  const { rows, nextCursor } = await newsPage(c, c.get('pool'), null);
  return c.json({ items: rows.map(publicView), nextCursor }, 200, noStore);
});

newsRoutes.get('/news/images/:id', async (c) => {
  const id = newsId(c.req.param('id'));
  const result = await c.get('pool').query<{ image_type: string; image_bytes: Buffer }>(
    'SELECT image_type, image_bytes FROM team_news WHERE image_id=$1', [id]);
  const image = result.rows[0];
  if (!image) throw notFound();
  return new Response(new Uint8Array(image.image_bytes), { headers: {
    'Content-Type': image.image_type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'public, max-age=60',
  } });
});

newsRoutes.get('/news/:id', async (c) => {
  const result = await c.get('pool').query<NewsRow>(
    `SELECT ${fields} FROM team_news WHERE id=$1`, [newsId(c.req.param('id'))]);
  if (!result.rows[0]) throw notFound();
  return c.json({ news: publicView(result.rows[0]) }, 200, noStore);
});

newsRoutes.get('/admin/access', async (c) => {
  const { userId, role } = await requireEditor(c);
  return c.json({ userId, role }, 200, noStore);
});

newsRoutes.get('/admin/news', async (c) => {
  const actor = await requireEditor(c);
  const { rows, nextCursor } = await newsPage(c, c.get('pool'), actor.role === 'admin' ? null : actor.userId);
  return c.json({ items: rows.map(editorView), nextCursor, teams }, 200, noStore);
});

newsRoutes.post('/admin/news', limitForm, async (c) => {
  const actor = await requireEditor(c);
  const { input, image } = await parseForm(c);
  const row = await transaction(c.get('pool'), async (client) => {
    await lockEditor(client, actor);
    const result = await client.query<NewsRow>(`INSERT INTO team_news
      (author_id, title, category, description, contact, application_url, starts_on, ends_on, image_id, image_type, image_bytes)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING ${fields}`,
    [actor.userId, input.title, input.category, input.description, input.contact, input.applicationUrl,
      input.startsOn, input.endsOn, image?.id, image?.type, image?.bytes]);
    return result.rows[0];
  });
  return c.json({ news: editorView(row) }, 201, noStore);
});

newsRoutes.patch('/admin/news/:id', limitForm, async (c) => {
  const actor = await requireEditor(c);
  const id = newsId(c.req.param('id'));
  const { input, image } = await parseForm(c);
  const version = versionInput.parse(input.expectedVersion);
  const row = await transaction(c.get('pool'), async (client) => {
    const editor = await lockEditor(client, actor);
    await lockNews(client, id, editor.role === 'admin' ? null : actor.userId, version);
    const result = await client.query<NewsRow>(`UPDATE team_news SET title=$2, category=$3, description=$4,
      contact=$5, application_url=$6, starts_on=$7, ends_on=$8, version=version+1,
      image_id=CASE WHEN $9::boolean THEN $10::uuid ELSE image_id END,
      image_type=CASE WHEN $9::boolean THEN $11::text ELSE image_type END,
      image_bytes=CASE WHEN $9::boolean THEN $12::bytea ELSE image_bytes END
      WHERE id=$1 RETURNING ${fields}`,
    [id, input.title, input.category, input.description, input.contact, input.applicationUrl, input.startsOn, input.endsOn,
      !!image || !!input.removeImage, image?.id, image?.type, image?.bytes]);
    return result.rows[0];
  });
  return c.json({ news: editorView(row) }, 200, noStore);
});

newsRoutes.delete('/admin/news/:id', async (c) => {
  const actor = await requireEditor(c);
  const id = newsId(c.req.param('id'));
  const { expectedVersion } = z.object({ expectedVersion: versionInput }).parse(await c.req.json().catch(() => null));
  await transaction(c.get('pool'), async (client) => {
    const editor = await lockEditor(client, actor);
    await lockNews(client, id, editor.role === 'admin' ? null : actor.userId, expectedVersion);
    await client.query('DELETE FROM team_news WHERE id=$1', [id]);
  });
  return c.json({ deleted: true }, 200, noStore);
});
