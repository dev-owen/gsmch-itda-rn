import type { Pool } from 'pg';
import { transaction } from './db.js';
import { z } from 'zod';
import { EventError, eventFieldSchema, eventInput, insertEvent, patchEvent, requireLockedEventAdmin, versionInput, type Actor } from './event-domain.js';
import { dateSchema } from './validation.js';

function normalizeSourceItem(value: string) {
  return value.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\p{C}\s]+/gu, '');
}

export const bulletinItemInput = z.strictObject({
  bulletinDate: dateSchema.refine(value => !value.startsWith('0000-'), '올바른 주보 발행일을 입력해 주세요.'),
  sourceItem: z.string().trim().min(1).max(240)
    .refine((value) => {
      const normalized = normalizeSourceItem(value);
      return !/[\u0000\uD800-\uDFFF]/u.test(value) && normalized.length > 0 && normalized.length <= 240;
    }, '주보에 인쇄된 항목 제목을 입력해 주세요.'),
});
const fields = eventFieldSchema.shape;
const approvedFields = z.strictObject({
  title: fields.title.optional(),
  category: fields.category.removeDefault().optional(),
  description: fields.description.removeDefault().optional(),
  memberDetails: fields.memberDetails.removeDefault().optional(),
  externalLinks: fields.externalLinks.removeDefault().optional(),
  location: fields.location.removeDefault().optional(),
  target: fields.target.removeDefault().optional(),
  startsAt: fields.startsAt.removeDefault().optional(),
  endsAt: fields.endsAt.removeDefault().optional(),
  allDay: fields.allDay.removeDefault().optional(),
  visibility: fields.visibility.removeDefault().optional(),
  publicationStatus: fields.publicationStatus.removeDefault().optional(),
}).refine(value => Object.keys(value).length > 0, '승인한 소식 정보를 입력해 주세요.');
export const bulletinApprovalInput = bulletinItemInput.extend({
  change: z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('create'), event: approvedFields }),
    z.strictObject({ kind: z.literal('update'), eventId: z.uuid(), expectedVersion: versionInput, event: approvedFields }),
  ]),
});

type BulletinItem = z.infer<typeof bulletinItemInput>;
type BulletinApproval = z.infer<typeof bulletinApprovalInput>;
type ImportRow = { id: string; source_item: string; event_id: string };
type ApprovalRow = {
  id: string; operation: 'create' | 'update'; approved_by: string; approved_at: Date; event_version: number;
};

const approvalColumns = 'id,operation,approved_by,approved_at,event_version';
function approvalView(row: ApprovalRow) {
  return { id: row.id, operation: row.operation, approvedBy: row.approved_by,
    approvedAt: row.approved_at.toISOString(), eventVersion: row.event_version };
}

async function findImport(db: Pick<Pool, 'query'>, bulletinDate: string, itemKey: string) {
  return (await db.query<ImportRow>(`SELECT id,source_item,event_id FROM event_bulletin_imports
    WHERE bulletin_date=$1 AND item_key=$2`, [bulletinDate, itemKey])).rows[0];
}

export async function getBulletinImport(pool: Pool, item: BulletinItem) {
  const imported = await findImport(pool, item.bulletinDate, normalizeSourceItem(item.sourceItem));
  if (!imported) return null;
  const { rows } = await pool.query<ApprovalRow>(`SELECT ${approvalColumns} FROM event_bulletin_approvals
    WHERE import_id=$1 ORDER BY event_version DESC`, [imported.id]);
  return { bulletinDate: item.bulletinDate, sourceItem: imported.source_item, eventId: imported.event_id,
    approvals: rows.map(approvalView) };
}

export async function applyBulletinApproval(pool: Pool, actor: Actor, input: BulletinApproval) {
  const { bulletinDate, sourceItem, change } = input;
  const itemKey = normalizeSourceItem(sourceItem);
  return transaction(pool, async (client) => {
    const admin = await requireLockedEventAdmin(client, actor);
    // Serialize writes for this issue/item, including when it has no row yet.
    // JSONB gives equivalent requests a stable fingerprint regardless of JSON key order.
    const { hash } = (await client.query<{ hash: string }>(`SELECT pg_advisory_xact_lock(hashtextextended($1,0)),
      encode(digest($2::jsonb::text,'sha256'),'hex') AS hash`,
    [`good-news:${bulletinDate}:${itemKey}`, JSON.stringify(change)])).rows[0];
    const existing = await findImport(client, bulletinDate, itemKey);
    if (existing) {
      const replay = (await client.query<ApprovalRow>(`SELECT ${approvalColumns} FROM event_bulletin_approvals
        WHERE import_id=$1 AND request_hash=$2`, [existing.id, hash])).rows[0];
      if (replay) return { eventId: existing.event_id, approval: approvalView(replay), replayed: true };
      if (change.kind === 'create' || change.eventId !== existing.event_id) {
        throw new EventError(409, 'BULLETIN_ITEM_ALREADY_IMPORTED', '이 주보 항목은 이미 소식에 연결되어 있습니다. 이전 반영 기록을 확인해 주세요.');
      }
    }
    const event = change.kind === 'create'
      ? await insertEvent(client, eventInput.parse(change.event))
      : await patchEvent(client, change.eventId, { ...change.event, expectedVersion: change.expectedVersion });
    const importId = existing?.id ?? (await client.query<{ id: string }>(`INSERT INTO event_bulletin_imports
      (bulletin_date,source_item,item_key,event_id) VALUES ($1,$2,$3,$4) RETURNING id`,
    [bulletinDate, sourceItem, itemKey, event.id])).rows[0].id;
    const approval = (await client.query<ApprovalRow>(`INSERT INTO event_bulletin_approvals
      (import_id,request_hash,operation,approved_by,event_version) VALUES ($1,$2,$3,$4,$5) RETURNING ${approvalColumns}`,
    [importId, hash, change.kind, admin.user_id, event.version])).rows[0];
    return { eventId: event.id, approval: approvalView(approval), replayed: false };
  });
}
