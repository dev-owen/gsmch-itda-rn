import { ANDROID_APP_PACKAGE, finishNativeLogin, exchangeNativeLogin, nativeLoginReturnPage } from './native-login.js';
import { Hono } from 'hono';
import { cors } from 'hono/cors';
import { HTTPException } from 'hono/http-exception';
import { Pool } from 'pg';
import { ZodError } from 'zod';
import { authOrigins, createAuth } from './auth.js';
import { isAccountOriginAllowed } from './account-security.js';
import { eventRoutes } from './events.js';
import { accountRoutes } from './account-routes.js';
import { ministryRoutes } from './ministry.js';
import { retreatRoutes } from './retreats.js';
import { syncRoutes } from './event-sync-routes.js';
import { scheduledBulletinSync, syncAdminRoutes } from './event-sync.js';
import { newsRoutes } from './team-news.js';
import { requireAdmin } from './event-users.js';
import { getBulletin, getPromotionCalendarEvents, getSiteInfo, replaceBulletin, toWorshipItem, transaction, type WorshipItemRow } from './db.js';
import { readImage } from './media.js';
import { automaticContentTranslation } from './content-translation.js';
import { publicResponseCache } from './public-cache.js';
import { privacyPages } from './privacy.js';
import { instrumentWorker, reportBulletinSync, reportWorkerException, reportWorkerRequest, workerSentryEnabled } from './sentry.js';
import type { AppEnv, Bindings } from './types.js';
import { bulletinInput, dateSchema, siteInfoInput, worshipItemsComplete } from './validation.js';

const app = new Hono<AppEnv>();
const noStore = { 'Cache-Control': 'no-store' };
const fail = (code: string, message: string, status: 400 | 401 | 403 | 404 | 409 | 422 | 500 | 503) =>
  Response.json({ code, message }, { status, headers: noStore });
const publicationError = '날짜·주제·설교와 예배 순서 담당자를 모두 입력해 주세요.';

app.use('*', async (c, next) => {
  const path = c.req.path;
  if (c.env.ITDA_REQUEST_LOGS !== '1' || !(path.startsWith('/v1/') || path.startsWith('/api/auth/'))) return next();
  const requestId = crypto.randomUUID();
  const startedAt = performance.now();
  c.set('requestId', requestId);
  await next();
  c.header('X-Request-Id', requestId);
  // Use only known route groups. Paths and query strings can contain identifiers and OAuth codes.
  const route = path.startsWith('/api/auth/') ? 'auth'
    : /^\/v1\/(account|account-merges|admin|bulletins|events|health|me|media|ministries|news|retreats|site-info|sync)(?:\/|$)/.exec(path)?.[1] ?? 'other';
  const fields = { requestId, route, method: c.req.method, status: c.res.status,
    durationMs: Math.round(performance.now() - startedAt) };
  console.info('itda_api_request', fields);
  reportWorkerRequest(c.env, fields);
});

app.use('/api/auth/*', (c, next) => cors({ origin: authOrigins(c.env).filter((value) => /^https?:\/\//.test(value)), credentials: true,
  exposeHeaders: ['X-Request-Id'], })(c, next));
app.use('/v1/*', (c, next) => cors({ origin: authOrigins(c.env).filter((value) => /^https?:\/\//.test(value)), credentials: true,
  allowHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key', 'X-Account-Operation-Token', 'expo-origin'],
  exposeHeaders: ['X-Request-Id'],
})(c, next));
// CORS controls reading responses; reject untrusted browser writes before running a handler.
// Native app requests have no Origin and still need a server-validated session.
app.use('/v1/*', async (c, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)
    && (!isAccountOriginAllowed(c.req.header('Origin'), authOrigins(c.env), c.env.BETTER_AUTH_URL)
      || (!c.req.header('Origin') && c.req.header('Sec-Fetch-Site') === 'cross-site'))) {
    return fail('UNTRUSTED_ORIGIN', '허용되지 않은 요청입니다.', 403);
  }
  await next();
});
// Translate only published public responses, after the source cache has finished.
app.use('/v1/*', automaticContentTranslation());
// Cache hits return before opening a database pool. CORS is applied per request.
app.use('/v1/*', publicResponseCache());
app.route('/', privacyPages);

app.get('/.well-known/assetlinks.json', c => {
  const fingerprints = (c.env.ANDROID_APP_CERT_SHA256 || '').split(',').map(s => s.trim().toUpperCase())
    .filter(s => /^(?:[A-F0-9]{2}:){31}[A-F0-9]{2}$/.test(s));
  return c.json(fingerprints.length ? [{ relation: ['delegate_permission/common.handle_all_urls'],
    target: { namespace: 'android_app', package_name: ANDROID_APP_PACKAGE, sha256_cert_fingerprints: fingerprints } }] : []);
});
app.get('/.well-known/apple-app-site-association', c => {
  const appIds = c.env.APPLE_TEAM_ID && c.env.APPLE_BUNDLE_ID
    ? [c.env.APPLE_TEAM_ID + '.' + c.env.APPLE_BUNDLE_ID] : [];
  return c.json({
    applinks: { details: appIds.length ? [{ appIDs: appIds, components: [{ '/': '/auth/callback' }, { '/': '/auth/proof' }] }] : [] },
    webcredentials: { apps: appIds },
  });
});

app.get('/auth/callback', c => nativeLoginReturnPage(c.req.raw, c.env.BETTER_AUTH_URL, 'callback'));
app.get('/auth/proof', c => nativeLoginReturnPage(c.req.raw, c.env.BETTER_AUTH_URL, 'proof'));

// Immutable public files are served before database and application-route middleware.
app.get('/v1/media/:key', async (c) => {
  const key = c.req.param('key');
  if (!/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(key)) return fail('NOT_FOUND', '이미지를 찾을 수 없습니다.', 404);
  const object = await c.env.MEDIA.get(key);
  if (!object) return fail('NOT_FOUND', '이미지를 찾을 수 없습니다.', 404);
  return new Response(object.body, { headers: { 'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream', 'Cache-Control': 'public, max-age=31536000, immutable' } });
});

app.use('*', async (c, next) => {
  const connectionString = c.env.HYPERDRIVE?.connectionString || c.env.DATABASE_URL;
  if (!connectionString) return fail('CONFIG_ERROR', '데이터베이스 연결이 설정되지 않았습니다.', 503);
  const pool = new Pool({ connectionString, max: 3, idleTimeoutMillis: 1000 });
  c.set('pool', pool);
  try { await next(); } finally { await pool.end(); }
});

app.post('/api/auth/native-exchange', c => exchangeNativeLogin(c.req.raw, c.env, c.get('pool')));

app.all('/api/auth/*', async (c) => {
  const path = new URL(c.req.url).pathname.replace(/\/+$/, '');
  if (['/api/auth/link-social', '/api/auth/unlink-account', '/api/auth/delete-user'].includes(path)) {
    return fail('ACCOUNT_OPERATION_REQUIRED', '계정 설정에서 본인 확인 후 진행해 주세요.', 403);
  }
  const response = await createAuth(c.env, c.get('pool')).handler(c.req.raw);
  return finishNativeLogin(response, path, c.env, c.get('pool'));
});

// News editing and the role lookup use their own Google session and role guard.
app.route('/v1', newsRoutes);

// All remaining admin routes require full administrator access.
app.use('/v1/admin/*', async (c, next) => {
  const member = await requireAdmin(c);
  c.set('adminUserId', member.userId);
  c.set('canManageMembers', member.adminScope === 'members');
  c.header('Cache-Control', 'no-store');
  await next();
});

app.route('/v1', eventRoutes);
app.route('/v1', accountRoutes);
app.route('/v1', retreatRoutes);
app.route('/v1', ministryRoutes);
app.route('/v1', syncRoutes);
app.route('/v1', syncAdminRoutes);

app.get('/v1/health', async (c) => {
  await c.get('pool').query('SELECT 1');
  return c.json({ status: 'ok' }, 200, noStore);
});

app.get('/v1/bulletins/current', async (c) => {
  const pool = c.get('pool');
  const [current, siteInfo, calendarEvents] = await Promise.all([
    pool.query<{ current_bulletin_id: string | null }>('SELECT current_bulletin_id FROM site_settings WHERE id = 1'),
    getSiteInfo(pool),
    getPromotionCalendarEvents(pool),
  ]);
  const id = current.rows[0]?.current_bulletin_id;
  const bulletin = id ? await getBulletin(pool, "b.id = $1 AND b.status = 'published'", id) : null;
  return c.json({ bulletin, siteInfo, calendarEvents }, 200, noStore);
});

app.get('/v1/bulletins', async (c) => {
  const cursor = c.req.query('cursor');
  if (cursor && !dateSchema.safeParse(cursor).success) return fail('INVALID_CURSOR', '목록 위치가 올바르지 않습니다.', 400);
  const rawLimit = Number(c.req.query('limit') || 12);
  if (!Number.isInteger(rawLimit) || rawLimit < 1) return fail('INVALID_LIMIT', '목록 크기가 올바르지 않습니다.', 400);
  const limit = Math.min(rawLimit, 20);
  const result = await c.get('pool').query<{ id: string; service_date: string; theme: string; published_at: string }>(
    `SELECT id, service_date::text, theme, published_at FROM bulletins
      WHERE status = 'published' AND id <> COALESCE((SELECT current_bulletin_id FROM site_settings WHERE id = 1), '00000000-0000-0000-0000-000000000000'::uuid)
      AND ($1::date IS NULL OR service_date < $1::date)
      ORDER BY service_date DESC LIMIT $2`, [cursor || null, limit + 1]
  );
  const rows = result.rows.slice(0, limit);
  return c.json({ items: rows.map((r) => ({ id: r.id, serviceDate: r.service_date, theme: r.theme, publishedAt: r.published_at })),
    nextCursor: result.rows.length > limit ? rows.at(-1)?.service_date : null }, 200, noStore);
});

app.get('/v1/bulletins/:date', async (c) => {
  const date = c.req.param('date');
  if (!dateSchema.safeParse(date).success) return fail('INVALID_DATE', '날짜가 올바르지 않습니다.', 400);
  const bulletin = await getBulletin(c.get('pool'), "b.service_date = $1 AND b.status = 'published'", date);
  if (!bulletin) return fail('NOT_FOUND', '해당 날짜의 주보가 없습니다.', 404);
  const [siteInfo, calendarEvents] = await Promise.all([getSiteInfo(c.get('pool')), getPromotionCalendarEvents(c.get('pool'))]);
  return c.json({ bulletin, siteInfo, calendarEvents }, 200, noStore);
});

app.get('/v1/admin/me', (c) => c.json({ userId: c.get('adminUserId'), canManageMembers: c.get('canManageMembers') }, 200, noStore));

app.get('/v1/admin/bulletins', async (c) => {
  const result = await c.get('pool').query<{ id: string; service_date: string; theme: string; status: string }>(
    'SELECT id, service_date::text, theme, status FROM bulletins ORDER BY service_date DESC LIMIT 100'
  );
  return c.json({ items: result.rows.map((r) => ({ id: r.id, serviceDate: r.service_date, theme: r.theme, status: r.status })) }, 200, noStore);
});

app.get('/v1/admin/bulletins/:id', async (c) => {
  const bulletin = await getBulletin(c.get('pool'), 'b.id = $1', c.req.param('id'));
  if (!bulletin) return fail('NOT_FOUND', '주보를 찾을 수 없습니다.', 404);
  return c.json({ bulletin, calendarEvents: await getPromotionCalendarEvents(c.get('pool')) }, 200, noStore);
});

app.post('/v1/admin/bulletins', async (c) => {
  const body = await c.req.json().catch(() => null);
  const parsed = dateSchema.safeParse(body?.serviceDate);
  if (!parsed.success) return fail('INVALID_DATE', '예배 날짜를 입력해 주세요.', 422);
  const id = await transaction(c.get('pool'), async (client) => {
    const inserted = await client.query<{ id: string }>('INSERT INTO bulletins (service_date) VALUES ($1) RETURNING id', [parsed.data]);
    const nextId = inserted.rows[0].id;
    await client.query(`INSERT INTO worship_items (bulletin_id, position, type, label, sermon, assignee)
      SELECT $1, position, type, label,
        CASE WHEN type = 'sermon' THEN '{"sermonTitle":"","scripture":""}'::jsonb ELSE '{}'::jsonb END, '' FROM worship_items
      WHERE bulletin_id = (SELECT id FROM bulletins WHERE status = 'published' AND service_date < $2 ORDER BY service_date DESC LIMIT 1) ORDER BY position`, [nextId, parsed.data]);
    return nextId;
  });
  return c.json({ id }, 201, noStore);
});

app.put('/v1/admin/bulletins/:id', async (c) => {
  const input = bulletinInput.parse(await c.req.json());
  const id = c.req.param('id');
  const found = await transaction(c.get('pool'), async (client) => {
    const row = await client.query<{ id: string; service_date: string; status: string }>('SELECT id, service_date::text, status FROM bulletins WHERE id = $1 FOR UPDATE', [id]);
    if (!row.rowCount) return false;
    if (row.rows[0].status === 'published' && row.rows[0].service_date !== input.serviceDate) throw new InputError('발행된 주보의 날짜는 바꿀 수 없습니다.');
    if (row.rows[0].status === 'published' && (!input.theme || !input.sermonTitle || !input.scripture || !input.preacher ||
      !worshipItemsComplete(input.worshipItems))) throw new InputError(publicationError);
    if (input.coverMediaId) {
      const media = await client.query('SELECT id FROM media_assets WHERE id = $1', [input.coverMediaId]);
      if (!media.rowCount) throw new InputError('대표 이미지를 찾을 수 없습니다.');
      if (!input.coverAltText) throw new InputError('이미지 대체 텍스트를 입력해 주세요.');
      await client.query('UPDATE media_assets SET alt_text = $2 WHERE id = $1', [input.coverMediaId, input.coverAltText]);
    }
    await replaceBulletin(client, id, input);
    return true;
  });
  if (!found) return fail('NOT_FOUND', '주보를 찾을 수 없습니다.', 404);
  return c.json({ bulletin: await getBulletin(c.get('pool'), 'b.id = $1', id) }, 200, noStore);
});

app.post('/v1/admin/bulletins/:id/publish', async (c) => {
  const id = c.req.param('id');
  const result = await transaction(c.get('pool'), async (client) => {
    const settings = await client.query<{ current_bulletin_id: string | null }>('SELECT current_bulletin_id FROM site_settings WHERE id = 1 FOR UPDATE');
    const row = await client.query<{ service_date: string; theme: string; sermon_title: string; scripture: string; preacher: string; status: string }>(
      'SELECT service_date::text, theme, sermon_title, scripture, preacher, status FROM bulletins WHERE id = $1 FOR UPDATE', [id]
    );
    if (!row.rows[0]) return 'missing';
    const b = row.rows[0];
    if (b.status === 'published') return settings.rows[0]?.current_bulletin_id === id ? 'published' : 'already-published';
    const items = await client.query<WorshipItemRow>('SELECT type, label, content, sermon, assignee FROM worship_items WHERE bulletin_id = $1', [id]);
    if (!dateSchema.safeParse(b.service_date).success || !b.theme.trim() || !b.sermon_title.trim() || !b.scripture.trim() || !b.preacher.trim() ||
      !worshipItemsComplete(items.rows.map(toWorshipItem))) return 'incomplete';
    await client.query("UPDATE bulletins SET status = 'published', published_at = COALESCE(published_at, now()), updated_at = now() WHERE id = $1", [id]);
    await client.query('UPDATE site_settings SET current_bulletin_id = $1 WHERE id = 1', [id]);
    return 'published';
  });
  if (result === 'missing') return fail('NOT_FOUND', '주보를 찾을 수 없습니다.', 404);
  if (result === 'already-published') return fail('ALREADY_PUBLISHED', '이미 발행된 지난 주보는 최신 주보로 다시 발행할 수 없습니다.', 409);
  if (result === 'incomplete') return fail('INCOMPLETE_BULLETIN', publicationError, 422);
  return c.json({ bulletin: await getBulletin(c.get('pool'), 'b.id = $1', id) }, 200, noStore);
});

app.get('/v1/admin/site-info', async (c) => c.json({ siteInfo: await getSiteInfo(c.get('pool')) }, 200, noStore));
app.put('/v1/admin/site-info', async (c) => {
  const input = siteInfoInput.parse(await c.req.json());
  await c.get('pool').query(`UPDATE site_info SET church_name = $1, worship_time = $2, gathering_time = $3,
    introduction = $4, vision = $5, address = $6, map_url = $7,
    recurring_info = COALESCE($8::jsonb, recurring_info), church_events = COALESCE($9::jsonb, church_events), updated_at = now() WHERE id = 1`,
    [input.churchName, input.worshipTime, input.gatheringTime, input.introduction, input.vision, input.address, input.mapUrl,
      input.recurringInfo ? JSON.stringify(input.recurringInfo) : null, input.churchEvents ? JSON.stringify(input.churchEvents) : null]);
  return c.json({ siteInfo: await getSiteInfo(c.get('pool')) }, 200, noStore);
});

app.post('/v1/admin/media', async (c) => {
  const form = await c.req.formData();
  const file = form.get('file');
  const altText = String(form.get('altText') || '').trim();
  if (!(file instanceof File) || !altText || altText.length > 200) return fail('INVALID_MEDIA', '이미지와 대체 텍스트를 입력해 주세요.', 422);
  let bytes: Uint8Array;
  try { bytes = await readImage(file); } catch (error) { return fail('INVALID_MEDIA', (error as Error).message, 422); }
  const id = crypto.randomUUID();
  const extension = file.type === 'image/jpeg' ? 'jpg' : file.type === 'image/png' ? 'png' : 'webp';
  const objectKey = `${id}.${extension}`;
  await c.env.MEDIA.put(objectKey, bytes, { httpMetadata: { contentType: file.type } });
  try {
    await c.get('pool').query('INSERT INTO media_assets (id, object_key, content_type, size_bytes, alt_text) VALUES ($1, $2, $3, $4, $5)',
      [id, objectKey, file.type, file.size, altText]);
  } catch (error) { await c.env.MEDIA.delete(objectKey); throw error; }
  return c.json({ id, url: `${c.env.PUBLIC_MEDIA_BASE_URL.replace(/\/$/, '')}/${objectKey}` }, 201, noStore);
});

class InputError extends Error {}
app.onError((error, c) => {
  if (error instanceof HTTPException) return error.getResponse();
  if (error instanceof ZodError) return fail('VALIDATION_ERROR', error.issues[0]?.message || '입력 내용을 확인해 주세요.', 422);
  if (error instanceof InputError) return fail('VALIDATION_ERROR', error.message, 422);
  const pgError = error as Error & { code?: string };
  if (pgError.code === '23505') return fail('DUPLICATE_DATE', '이미 해당 날짜의 주보가 있습니다.', 409);
  if (pgError.code === '22P02') return fail('INVALID_ID', '요청한 항목을 찾을 수 없습니다.', 404);
  // PostgreSQL details may contain full application rows, including prayer/contact data.
  const requestId = c.get('requestId');
  console.error('api_request_failed', { requestId, name: error.name, code: pgError.code || 'UNKNOWN' });
  if (requestId && workerSentryEnabled(c.env)) reportWorkerException(error, requestId);
  return fail('SERVER_ERROR', '요청을 처리하지 못했습니다.', 500);
});

export { app };
const worker = {
  fetch: app.fetch,
  async scheduled(_controller: ScheduledController, env: Bindings, _ctx: ExecutionContext) {
    try {
      await scheduledBulletinSync(env);
      if (workerSentryEnabled(env)) reportBulletinSync('completed');
    } catch (error) {
      if (workerSentryEnabled(env)) reportBulletinSync('failed');
      throw error;
    }
  },
} satisfies ExportedHandler<Bindings>;
const sentryWorker = instrumentWorker({ ...worker });

export default {
  fetch(request, env, ctx) {
    return (workerSentryEnabled(env) ? sentryWorker : worker).fetch(request, env, ctx);
  },
  scheduled(controller, env, ctx) {
    return workerSentryEnabled(env) ? sentryWorker.scheduled(controller, env, ctx) : ctx.waitUntil(worker.scheduled(controller, env, ctx));
  },
} satisfies ExportedHandler<Bindings>;
