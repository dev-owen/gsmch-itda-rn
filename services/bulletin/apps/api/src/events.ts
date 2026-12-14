import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import { HTTPException } from 'hono/http-exception';
import { z, ZodError } from 'zod';
import type { AppEnv } from './types.js';
import { transaction } from './db.js';
import { getUser, requireUser, requireAdmin, requireMemberAdmin, type AppMember } from './event-users.js';
import { adminMemberView, findAdminMember, updateAdminMemberProfile, type AdminMemberRow } from './admin-members.js';
import { phoneNumberInput, signupProfileInput } from './retreat-validation.js';
import { MAX_IMAGE_BYTES, readImage } from './media.js';
import { applyBulletinApproval, bulletinApprovalInput, bulletinItemInput, getBulletinImport } from './event-bulletin-import.js';
import { adminEvent, announcementEvent, attendanceInput, cancelRegistration, cancellationInput, correctParticipantName, checkAdminGrant, ensureActiveMember,
  eventInput, EventError, insertEvent, lockMembers, memberView, nameInput, patchEvent,
  registrationView, requireLockedEventAdmin, setAttendance, versionInput, type EventRow,
  iso, updateEventForAdmin, updateMemberProfile, type MemberRow, type RegistrationRow } from './event-domain.js';

export const eventRoutes = new Hono<AppEnv>();
const noStore = { 'Cache-Control': 'no-store' };
const uuid = z.uuid();
const expected = z.object({ expectedVersion: versionInput }).strict();
const registrationName = z.object({ participantName: nameInput, expectedVersion: versionInput }).strict();
const profileSupplement = z.object({ memberInformationConsent: z.literal(true), phoneNumber: phoneNumberInput.optional() }).strict();
const profileSubmission = z.union([signupProfileInput, profileSupplement]);
function page(c: Parameters<typeof requireAdmin>[0], defaultLimit = 50) {
  return { limit: z.coerce.number().int().min(1).max(100).parse(c.req.query('limit') || defaultLimit), cursor: c.req.query('cursor') || null };
}

eventRoutes.use('*', async (c, next) => { await next(); c.header('Cache-Control', 'no-store'); });
eventRoutes.onError((error, c) => {
  if (error instanceof HTTPException) return error.getResponse();
  if (error instanceof ZodError) return c.json({ code: 'VALIDATION_ERROR', message: error.issues[0]?.message || '입력 내용을 확인해 주세요.' }, 422, noStore);
  if (error instanceof SyntaxError) return c.json({ code: 'INVALID_JSON', message: '요청 내용을 확인해 주세요.' }, 400, noStore);
  throw error;
});

function canSee(event: EventRow, member: AppMember | null) {
  return event.publication_status === 'published' && (event.visibility === 'public' || member?.isMemberVerified);
}
const photoObjectKey = (key: string) => `event-photos/${key}`;
const missingPhoto = () => new EventError(404, 'NOT_FOUND', '소식 사진을 찾을 수 없습니다.');
async function getEventPhoto(c: Parameters<typeof requireAdmin>[0], admin = false) {
  const id = uuid.parse(c.req.param('id'));
  const key = uuid.parse(c.req.param('key'));
  if (admin) await requireAdmin(c);
  const event = (await c.get('pool').query<EventRow>(
    'SELECT visibility,publication_status FROM events WHERE id=$1 AND photo_key=$2 AND deleted_at IS NULL', [id, key])).rows[0];
  if (!event || (!admin && !canSee(event, event.visibility === 'members' ? await getUser(c) : null))) throw missingPhoto();
  const image = await c.env.MEDIA.get(photoObjectKey(key));
  const contentType = image?.httpMetadata?.contentType;
  if (!image || !contentType || !['image/jpeg', 'image/png', 'image/webp'].includes(contentType)) throw missingPhoto();
  return new Response(image.body, { headers: { ...noStore, 'Content-Type': contentType, 'X-Content-Type-Options': 'nosniff' } });
}
function ownMemberView(row: MemberRow, member: AppMember) {
  return { ...memberView(row), cellName: row.cell_name ?? null, teamName: row.team_name ?? null, role: member.role, profileImageUrl: member.profileImageUrl };
}
eventRoutes.get('/events', async (c) => {
  const member = await getUser(c);
  const limit = z.coerce.number().int().min(1).max(100).parse(c.req.query('limit') || 20);
  const cursor = c.req.query('cursor') ? uuid.parse(c.req.query('cursor')) : null;
  const category = c.req.query('category') ? z.enum(['event', 'recruitment']).parse(c.req.query('category')) : null;
  const result = await c.get('pool').query<EventRow>(`SELECT * FROM events
    WHERE publication_status = 'published' AND (visibility = 'public' OR $1::boolean)
      AND ($2::text IS NULL OR category = $2)
      AND ($3::uuid IS NULL OR (COALESCE(starts_at,'infinity'::timestamptz),id) >
        (SELECT COALESCE(starts_at,'infinity'::timestamptz),id FROM events WHERE id=$3))
    ORDER BY starts_at NULLS LAST,id LIMIT $4`, [!!member?.isMemberVerified, category, cursor, limit + 1]);
  const items = result.rows.slice(0, limit);
  return c.json({ items: items.map((event) => announcementEvent(event)), nextCursor: result.rows.length > limit ? items.at(-1)!.id : null }, 200, noStore);
});

eventRoutes.get('/events/:id', async (c) => {
  const id = uuid.parse(c.req.param('id'));
  const member = await getUser(c);
  const event = (await c.get('pool').query<EventRow>('SELECT * FROM events WHERE id=$1', [id])).rows[0];
  if (!event || !canSee(event, member)) throw new EventError(404, 'NOT_FOUND', '행사를 찾을 수 없습니다.');
  return c.json({ event: announcementEvent(event, !!member) }, 200, noStore);
});
eventRoutes.get('/events/:id/photo/:key', c => getEventPhoto(c));

eventRoutes.get('/me', async (c) => {
  const member = await requireUser(c);
  const row = (await c.get('pool').query<MemberRow>('SELECT * FROM app_users WHERE user_id=$1', [member.userId])).rows[0];
  return c.json({ user: ownMemberView(row, member) }, 200, noStore);
});
eventRoutes.patch('/me', async (c) => {
  const member = await requireUser(c);
  const row = await updateMemberProfile(c.get('pool'), member, await c.req.json());
  return c.json({ user: ownMemberView(row, member) }, 200, noStore);
});
eventRoutes.post('/me/complete-profile', async (c) => {
  const member = await requireUser(c);
  const input = profileSubmission.parse(await c.req.json());
  const row = await transaction(c.get('pool'), async (client) => {
    const current = ensureActiveMember((await lockMembers(client, [member.userId]))[0], member);
    const apple = member.authProviderId === 'apple';
    const storedPhone = phoneNumberInput.safeParse(current.phone_number);
    const phoneNumber = apple ? input.phoneNumber : undefined;
    if (apple && !storedPhone.success && !phoneNumber) throw new EventError(422, 'VALIDATION_ERROR', '연락처를 입력해 주세요.');
    if (current.signup_completed_at) {
      const missingPhone = !storedPhone.success ? phoneNumber : undefined;
      if (current.member_information_consented_at && !missingPhone) return current;
      return (await client.query<MemberRow>(`UPDATE app_users SET
        phone_number=COALESCE($2,phone_number),
        member_information_consented_at=COALESCE(member_information_consented_at,now()),
        version=version+1,updated_at=now() WHERE user_id=$1 RETURNING *`, [member.userId, missingPhone ?? null])).rows[0];
    }
    if (!('name' in input)) throw new EventError(422, 'VALIDATION_ERROR', '가입 기본 정보를 입력해 주세요.');
    return (await client.query<MemberRow>(`UPDATE app_users SET name=$2,gender=$3,peer_group=$4,signup_completed_at=now(),
      phone_number=COALESCE($5,phone_number),
      member_information_consented_at=COALESCE(member_information_consented_at,now()),
      verification_requested_at=CASE WHEN $4::text IS NOT NULL AND NOT is_member_verified
        THEN COALESCE(verification_requested_at,now()) ELSE verification_requested_at END,
      version=version+1,updated_at=now() WHERE user_id=$1 RETURNING *`,
    [member.userId, input.name, input.gender, input.peerGroup, phoneNumber ?? null])).rows[0];
  });
  return c.json({ user: ownMemberView(row, member) }, 200, noStore);
});
eventRoutes.post('/me/member-verification', async (c) => {
  const member = await requireUser(c);
  const input = z.object({ memberInformationConsent: z.literal(true).optional() }).strict().parse(await c.req.json());
  const row = await transaction(c.get('pool'), async (client) => {
    const current = ensureActiveMember((await lockMembers(client, [member.userId]))[0], member);
    if (!current.member_information_consented_at && !input.memberInformationConsent) {
      throw new EventError(422, 'MEMBER_INFORMATION_CONSENT_REQUIRED', '성도 정보 수집·이용에 별도로 동의해 주세요.');
    }
    return (await client.query<MemberRow>(`UPDATE app_users SET verification_requested_at=now(),
      member_information_consented_at=COALESCE(member_information_consented_at,now()),
      version=version+1,updated_at=now() WHERE user_id=$1 RETURNING *`, [member.userId])).rows[0];
  });
  return c.json({ user: ownMemberView(row, member) }, 200, noStore);
});
eventRoutes.get('/me/registrations', async (c) => {
  const member = await requireUser(c);
  const { limit, cursor } = page(c);
  if (cursor) uuid.parse(cursor);
  const result = await c.get('pool').query<RegistrationRow & { event: EventRow }>(`SELECT r.*,to_jsonb(e) AS event
    FROM registrations r JOIN events e ON e.id=r.event_id WHERE r.user_id=$1
      AND ($2::uuid IS NULL OR (r.created_at,r.id) < (SELECT created_at,id FROM registrations WHERE id=$2 AND user_id=$1))
    ORDER BY r.created_at DESC,r.id DESC LIMIT $3`, [member.userId, cursor, limit + 1]);
  const rows = result.rows.slice(0, limit);
  return c.json({ items: rows.map((row) => registrationView(row, row.event)), nextCursor: result.rows.length > limit ? rows.at(-1)!.id : null }, 200, noStore);
});
eventRoutes.get('/me/registrations/:id', async (c) => {
  const member = await requireUser(c);
  const result = await c.get('pool').query<RegistrationRow & { event: EventRow }>(`SELECT r.*,to_jsonb(e) AS event
    FROM registrations r JOIN events e ON e.id=r.event_id WHERE r.id=$1 AND r.user_id=$2`, [uuid.parse(c.req.param('id')), member.userId]);
  if (!result.rows[0]) throw new EventError(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
  return c.json({ registration: registrationView(result.rows[0], result.rows[0].event) }, 200, noStore);
});
eventRoutes.post('/events/:id/registrations', (c) =>
  c.json({ code: 'IN_APP_REGISTRATION_DISABLED', message: '행사 안내에 연결된 외부 신청 링크를 확인해 주세요.' }, 410, noStore));
eventRoutes.delete('/me/registrations/:id', async (c) => {
  const member = await requireUser(c);
  const input = cancellationInput.parse(await c.req.json());
  const result = await cancelRegistration(c.get('pool'), member, uuid.parse(c.req.param('id')), input.expectedVersion);
  return c.json({ registration: registrationView(result.registration, result.event) }, 200, noStore);
});
eventRoutes.patch('/me/registrations/:id', async (c) => {
  const member = await requireUser(c);
  const input = registrationName.parse(await c.req.json());
  const result = await correctParticipantName(c.get('pool'), member, uuid.parse(c.req.param('id')), input.participantName, input.expectedVersion);
  return c.json({ registration: registrationView(result.registration, result.event) }, 200, noStore);
});

eventRoutes.get('/admin/users', async (c) => {
  await requireMemberAdmin(c);
  const { limit, cursor } = page(c);
  if (cursor) z.string().min(1).max(200).parse(cursor);
  const search = z.string().trim().max(100).parse(c.req.query('search') || '');
  const verification = c.req.query('verification') ? z.enum(['verified', 'pending', 'unverified']).parse(c.req.query('verification')) : null;
  const phoneSearch = search.replace(/[\s().-]/g, '');
  const result = await c.get('pool').query<Pick<AdminMemberRow, 'user_id' | 'name' | 'role' | 'is_member_verified' | 'verification_requested_at' | 'created_at'>>(`
    SELECT m.user_id,m.name,m.role,m.is_member_verified,m.verification_requested_at,m.created_at
    FROM app_users m LEFT JOIN "user" u ON u.id=m.user_id
    WHERE m.status='active' AND ($1='' OR m.name ILIKE '%' || $1 || '%' OR u.email ILIKE '%' || $1 || '%'
      OR ($4<>'' AND m.phone_number ILIKE '%' || $4 || '%'))
      AND ($2::text IS NULL OR (m.name,m.user_id) > (SELECT name,user_id FROM app_users WHERE user_id=$2))
      AND ($5::text IS NULL OR ($5='verified' AND m.is_member_verified)
        OR ($5='pending' AND NOT m.is_member_verified AND m.verification_requested_at IS NOT NULL)
        OR ($5='unverified' AND NOT m.is_member_verified AND m.verification_requested_at IS NULL))
    ORDER BY m.name,m.user_id LIMIT $3`, [search, cursor, limit + 1, phoneSearch, verification]);
  const rows = result.rows.slice(0, limit);
  return c.json({ items: rows.map(row => ({ id: row.user_id, name: row.name, role: row.role,
    isMemberVerified: row.is_member_verified, verificationRequestedAt: iso(row.verification_requested_at), createdAt: iso(row.created_at) })), nextCursor: result.rows.length > limit ? rows.at(-1)!.user_id : null }, 200, noStore);
});
eventRoutes.get('/admin/users/:id', async (c) => {
  await requireMemberAdmin(c);
  const id = z.string().min(1).max(200).parse(c.req.param('id'));
  return c.json({ user: adminMemberView(await findAdminMember(c.get('pool'), id)) }, 200, noStore);
});
eventRoutes.get('/admin/users/:id/registrations', async (c) => {
  await requireMemberAdmin(c);
  const id = z.string().min(1).max(200).parse(c.req.param('id'));
  await findAdminMember(c.get('pool'), id);
  const { limit, cursor } = page(c);
  if (cursor) uuid.parse(cursor);
  const result = await c.get('pool').query<RegistrationRow & { event: EventRow }>(`SELECT r.*,to_jsonb(e) AS event
    FROM registrations r JOIN events e ON e.id=r.event_id WHERE r.user_id=$1
      AND ($2::uuid IS NULL OR (r.created_at,r.id) < (SELECT created_at,id FROM registrations WHERE id=$2 AND user_id=$1))
    ORDER BY r.created_at DESC,r.id DESC LIMIT $3`, [id, cursor, limit + 1]);
  const rows = result.rows.slice(0, limit);
  return c.json({ items: rows.map(row => ({ ...registrationView(row, row.event), userId: row.user_id, checkedBy: row.checked_by })),
    nextCursor: result.rows.length > limit ? rows.at(-1)!.id : null }, 200, noStore);
});
eventRoutes.patch('/admin/users/:id/profile', async (c) => {
  const member = await requireMemberAdmin(c);
  const id = z.string().min(1).max(200).parse(c.req.param('id'));
  const row = await updateAdminMemberProfile(c.get('pool'), member, id, await c.req.json());
  return c.json({ user: adminMemberView(row) }, 200, noStore);
});
async function verifyMember(c: Parameters<typeof requireAdmin>[0]) {
  const member = await requireMemberAdmin(c);
  const input = z.object({ isMemberVerified: z.boolean(), expectedVersion: versionInput }).strict().parse(await c.req.json());
  const id = c.req.param('id')!;
  const row = await transaction(c.get('pool'), async (client) => {
    const users = await lockMembers(client, [member.userId, id]);
    const admin = ensureActiveMember(users.find((row) => row.user_id === member.userId), member);
    await checkAdminGrant(client, admin, true);
    const target = ensureActiveMember(users.find((row) => row.user_id === id));
    if (target.version !== input.expectedVersion) throw new EventError(409, 'USER_CHANGED', '변경된 사용자 정보를 확인해 주세요.');
    return (await client.query<MemberRow>(`UPDATE app_users SET is_member_verified=$2,
      member_verification_revoked_at=CASE WHEN $2 THEN NULL ELSE now() END,
      verification_requested_at=NULL,version=version+1,updated_at=now() WHERE user_id=$1 RETURNING *`, [id, input.isMemberVerified])).rows[0];
  });
  return c.json({ user: memberView(row) }, 200, noStore);
}
eventRoutes.patch('/admin/users/:id', verifyMember);
eventRoutes.post('/admin/users/:id/member-verification', verifyMember);

eventRoutes.get('/admin/events', async (c) => {
  await requireAdmin(c);
  const { limit, cursor } = page(c);
  if (cursor) uuid.parse(cursor);
  const search = z.string().trim().max(100).parse(c.req.query('search') || '');
  const publicationStatus = z.enum(['draft', 'published', 'hidden']).optional().parse(c.req.query('publicationStatus'));
  const result = await c.get('pool').query<EventRow>(`SELECT * FROM events
    WHERE deleted_at IS NULL
      AND ($1::uuid IS NULL OR (created_at,id) < (SELECT created_at,id FROM events WHERE id=$1))
      AND ($3::text='' OR strpos(lower(title),lower($3)) > 0 OR strpos(lower(description),lower($3)) > 0 OR strpos(lower(location),lower($3)) > 0)
      AND ($4::text IS NULL OR publication_status=$4)
    ORDER BY created_at DESC,id DESC LIMIT $2`, [cursor, limit + 1, search, publicationStatus ?? null]);
  const rows = result.rows.slice(0, limit);
  return c.json({ items: rows.map(adminEvent), nextCursor: result.rows.length > limit ? rows.at(-1)!.id : null }, 200, noStore);
});
eventRoutes.get('/admin/event-sources', async (c) => {
  await requireAdmin(c);
  const { limit, cursor } = page(c);
  if (cursor) uuid.parse(cursor);
  const search = z.string().max(100).parse(c.req.query('search') || '');
  const result = await c.get('pool').query<{ id: string; bulletin_id: string; title: string; body: string; details: unknown; url: string | null }>(
    `SELECT p.id,p.bulletin_id,p.title,p.body,p.details,p.url FROM promotions p JOIN bulletins b ON b.id=p.bulletin_id
      WHERE b.status='published' AND ($1='' OR p.title ILIKE '%' || $1 || '%')
        AND ($2::uuid IS NULL OR (b.service_date,p.id) < (SELECT b2.service_date,p2.id FROM promotions p2 JOIN bulletins b2 ON b2.id=p2.bulletin_id WHERE p2.id=$2))
      ORDER BY b.service_date DESC,p.id DESC LIMIT $3`, [search, cursor, limit + 1]);
  const rows = result.rows.slice(0, limit);
  return c.json({ items: rows.map((row) => ({ id: row.id, bulletinId: row.bulletin_id, title: row.title, body: row.body, details: row.details, url: row.url || '' })),
    nextCursor: result.rows.length > limit ? rows.at(-1)!.id : null }, 200, noStore);
});
eventRoutes.get('/admin/events/:id', async (c) => {
  await requireAdmin(c);
  const event = (await c.get('pool').query<EventRow>('SELECT * FROM events WHERE id=$1 AND deleted_at IS NULL', [uuid.parse(c.req.param('id'))])).rows[0];
  if (!event) throw new EventError(404, 'NOT_FOUND', '행사를 찾을 수 없습니다.');
  return c.json({ event: adminEvent(event) }, 200, noStore);
});
eventRoutes.get('/admin/events/:id/photo/:key', c => getEventPhoto(c, true));
eventRoutes.get('/admin/event-bulletin-imports', async (c) => {
  await requireAdmin(c);
  const item = bulletinItemInput.parse({ bulletinDate: c.req.query('bulletinDate'), sourceItem: c.req.query('sourceItem') });
  return c.json({ import: await getBulletinImport(c.get('pool'), item) }, 200, noStore);
});
eventRoutes.post('/admin/event-bulletin-imports', async (c) => {
  const member = await requireAdmin(c);
  const input = bulletinApprovalInput.parse(await c.req.json());
  const result = await applyBulletinApproval(c.get('pool'), member, input);
  return c.json(result, !result.replayed && input.change.kind === 'create' ? 201 : 200, noStore);
});
eventRoutes.post('/admin/events', async (c) => {
  const member = await requireAdmin(c);
  const input = eventInput.parse(await c.req.json());
  const event = await transaction(c.get('pool'), async (client) => {
    await requireLockedEventAdmin(client, member);
    return insertEvent(client, input);
  });
  return c.json({ event: adminEvent(event) }, 201, noStore);
});
async function updateEvent(c: Parameters<typeof requireAdmin>[0]) {
  const member = await requireAdmin(c);
  const id = uuid.parse(c.req.param('id'));
  const event = await updateEventForAdmin(c.get('pool'), member, id, await c.req.json());
  return c.json({ event: adminEvent(event) }, 200, noStore);
}
const limitPhotoUpload = bodyLimit({ maxSize: MAX_IMAGE_BYTES + 128 * 1024,
  onError: c => c.json({ code: 'INVALID_MEDIA', message: '사진과 소식의 용량 한도를 초과했습니다.' }, 413, noStore) });
const multipart = (type: string | undefined) => /^multipart\/form-data(?:\s*;|$)/i.test(type ?? '');
eventRoutes.patch('/admin/events/:id', (c, next) => multipart(c.req.header('Content-Type')) ? limitPhotoUpload(c, next) : next(), async c => {
  if (!multipart(c.req.header('Content-Type'))) return updateEvent(c);
  const member = await requireAdmin(c);
  const id = uuid.parse(c.req.param('id'));
  const form = await c.req.formData().catch(() => null);
  const rawEvent = form?.get('event');
  const photo = form?.get('photo');
  if (typeof rawEvent !== 'string' || form?.getAll('photo').length !== 1 || (photo !== '' && !(photo instanceof File))) {
    throw new EventError(422, 'INVALID_MEDIA', '소식 정보와 사진 한 장을 확인해 주세요.');
  }
  const patch: unknown = JSON.parse(rawEvent);
  const upload = photo instanceof File ? photo : null;
  const bytes = upload ? await readImage(upload).catch((error: Error) => { throw new EventError(422, 'INVALID_MEDIA', error.message); }) : null;
  const key = bytes ? crypto.randomUUID() : null;
  const { event, previousKey } = await transaction(c.get('pool'), async client => {
    await requireLockedEventAdmin(client, member);
    const updated = await patchEvent(client, id, patch);
    const result = await client.query<EventRow>('UPDATE events SET photo_key=$2 WHERE id=$1 RETURNING *', [id, key]);
    if (upload && bytes && key) await c.env.MEDIA.put(photoObjectKey(key), bytes, { httpMetadata: { contentType: upload.type } });
    return { event: result.rows[0], previousKey: updated.photo_key };
  });
  if (previousKey) await c.env.MEDIA.delete(photoObjectKey(previousKey)).catch(() => console.warn('event_photo_cleanup_failed'));
  return c.json({ event: adminEvent(event) }, 200, noStore);
});
eventRoutes.put('/admin/events/:id', updateEvent);
async function changeEventState(c: Parameters<typeof requireAdmin>[0], action: 'hidden' | 'archived' | 'cancelled' | 'completed') {
  const member = await requireAdmin(c);
  const id = uuid.parse(c.req.param('id'));
  const input = expected.parse(await c.req.json());
  const event = await transaction(c.get('pool'), async (client) => {
    await requireLockedEventAdmin(client, member);
    const row = (await client.query<EventRow>('SELECT * FROM events WHERE id=$1 FOR UPDATE', [id])).rows[0];
    if (!row || (row.deleted_at && action !== 'archived')) throw new EventError(404, 'NOT_FOUND', '행사를 찾을 수 없습니다.');
    if (row.deleted_at) return row;
    if (row.version !== input.expectedVersion) throw new EventError(409, 'EVENT_CHANGED', '변경된 행사를 다시 확인해 주세요.');
    if (action === 'archived') return (await client.query<EventRow>(`UPDATE events SET deleted_at=now(),publication_status='hidden',
      registration_enabled=false,version=version+1,updated_at=now() WHERE id=$1 RETURNING *`, [id])).rows[0];
    if (action === 'hidden') return (await client.query<EventRow>("UPDATE events SET publication_status='hidden',version=version+1,updated_at=now() WHERE id=$1 RETURNING *", [id])).rows[0];
    if (row.lifecycle_status !== 'active' && row.lifecycle_status !== action) throw new EventError(409, 'EVENT_CLOSED', '이미 취소·종료된 행사입니다.');
    return (await client.query<EventRow>(`UPDATE events SET lifecycle_status=$2,registration_enabled=false,
      cancelled_at=CASE WHEN $2='cancelled' THEN COALESCE(cancelled_at,now()) ELSE cancelled_at END,
      completed_at=CASE WHEN $2='completed' THEN COALESCE(completed_at,now()) ELSE completed_at END,
      version=version+1,updated_at=now() WHERE id=$1 RETURNING *`, [id, action])).rows[0];
  });
  return c.json(action === 'archived' ? { deleted: true } : { event: adminEvent(event) }, 200, noStore);
}
eventRoutes.delete('/admin/events/:id', (c) => changeEventState(c, 'hidden'));
eventRoutes.post('/admin/events/:id/archive', (c) => changeEventState(c, 'archived'));
eventRoutes.post('/admin/events/:id/cancel', (c) => changeEventState(c, 'cancelled'));
eventRoutes.post('/admin/events/:id/complete', (c) => changeEventState(c, 'completed'));

eventRoutes.get('/admin/events/:id/registrations', async (c) => {
  await requireMemberAdmin(c);
  const { limit, cursor } = page(c);
  if (cursor) uuid.parse(cursor);
  const search = z.string().max(100).parse(c.req.query('search') || '');
  const result = await c.get('pool').query<RegistrationRow>(`SELECT * FROM registrations WHERE event_id=$1
    AND ($2='' OR participant_name ILIKE '%' || $2 || '%' OR confirmation_code ILIKE '%' || $2 || '%')
    AND ($3::uuid IS NULL OR (participant_name,id) > (SELECT participant_name,id FROM registrations WHERE id=$3 AND event_id=$1))
    ORDER BY participant_name,id LIMIT $4`, [uuid.parse(c.req.param('id')), search, cursor, limit + 1]);
  const rows = result.rows.slice(0, limit);
  return c.json({ items: rows.map((row) => ({ ...registrationView(row), userId: row.user_id, checkedBy: row.checked_by })),
    nextCursor: result.rows.length > limit ? rows.at(-1)!.id : null }, 200, noStore);
});
eventRoutes.patch('/admin/events/:id/registrations/:registrationId/attendance', async (c) => {
  const member = await requireMemberAdmin(c);
  const registrationId = uuid.parse(c.req.param('registrationId'));
  const association = await c.get('pool').query('SELECT 1 FROM registrations WHERE id=$1 AND event_id=$2', [registrationId, uuid.parse(c.req.param('id'))]);
  if (!association.rowCount) throw new EventError(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
  const result = await setAttendance(c.get('pool'), member, registrationId, attendanceInput.parse(await c.req.json()));
  return c.json({ registration: registrationView(result.registration, result.event) }, 200, noStore);
});
eventRoutes.delete('/admin/events/:id/registrations/:registrationId', async (c) => {
  const member = await requireMemberAdmin(c);
  const registrationId = uuid.parse(c.req.param('registrationId'));
  const association = await c.get('pool').query('SELECT 1 FROM registrations WHERE id=$1 AND event_id=$2', [registrationId, uuid.parse(c.req.param('id'))]);
  if (!association.rowCount) throw new EventError(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
  const input = cancellationInput.parse(await c.req.json());
  const result = await cancelRegistration(c.get('pool'), member, registrationId, input.expectedVersion);
  return c.json({ registration: registrationView(result.registration, result.event) }, 200, noStore);
});
