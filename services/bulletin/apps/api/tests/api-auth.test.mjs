import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHash, createHmac, generateKeyPairSync, randomUUID, sign, webcrypto } from 'node:crypto';
import pg from 'pg';
import { symmetricEncrypt } from 'better-auth/crypto';
import { migrateCredentials } from '../../../deployment/rotate-credentials.mjs';
import { app } from '../.test-dist/index.js';
import { PRIVACY_VERSION } from '../.test-dist/privacy.js';

globalThis.crypto ??= webcrypto;
const databaseUrl = process.env.ACCOUNT_TEST_DATABASE_URL || process.env.EVENT_TEST_DATABASE_URL;
const secret = 'test-only-api-session-authentication-secret-89e7a1b';
const authSchema = `
CREATE TABLE "user" (id text PRIMARY KEY,name text NOT NULL,email text NOT NULL UNIQUE,
  "emailVerified" boolean NOT NULL DEFAULT false,image text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),"updatedAt" timestamptz NOT NULL DEFAULT now());
CREATE TABLE "account" (id text PRIMARY KEY,"userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  "providerId" text NOT NULL,"accountId" text NOT NULL,"accessToken" text,"refreshToken" text,"idToken" text,
  "accessTokenExpiresAt" timestamptz,"refreshTokenExpiresAt" timestamptz,scope text,password text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),"updatedAt" timestamptz NOT NULL DEFAULT now(),
  UNIQUE("providerId","accountId"));
CREATE TABLE "session" (id text PRIMARY KEY,"userId" text NOT NULL REFERENCES "user"(id) ON DELETE CASCADE,
  token text NOT NULL UNIQUE,"expiresAt" timestamptz NOT NULL,"ipAddress" text,"userAgent" text,
  "createdAt" timestamptz NOT NULL DEFAULT now(),"updatedAt" timestamptz NOT NULL DEFAULT now());
CREATE TABLE verification (id text PRIMARY KEY,identifier text NOT NULL,value text NOT NULL,
  "expiresAt" timestamptz NOT NULL,"createdAt" timestamptz NOT NULL DEFAULT now(),"updatedAt" timestamptz NOT NULL DEFAULT now());`;

function sessionCookie(token) {
  // Better Auth's signed session cookie: HMAC-SHA256 with standard base64 padding.
  const signature = createHmac('sha256', secret).update(token).digest('base64');
  return `better-auth.session_token=${encodeURIComponent(`${token}.${signature}`)}`;
}

async function fixture(run, envOverrides = {}) {
  const admin = new pg.Pool({ connectionString: databaseUrl, max: 1 });
  const schema = `api_auth_${randomUUID().replaceAll('-', '')}`;
  const setup = await admin.connect();
  try {
    await setup.query('SELECT pg_advisory_lock(87361829)');
    try { await setup.query('CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public'); }
    finally { await setup.query('SELECT pg_advisory_unlock(87361829)'); }
  } finally { setup.release(); }
  await admin.query(`CREATE SCHEMA ${schema}`);
  const connection = new URL(databaseUrl);
  connection.searchParams.set('options', `-c search_path=${schema},public`);
  const pool = new pg.Pool({ connectionString: connection.href, max: 3 });
  const env = {
    DATABASE_URL: connection.href, WEB_ORIGIN: 'http://localhost:5173',
    BETTER_AUTH_URL: 'http://localhost:8787', BETTER_AUTH_SECRET: secret,
    GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', MOBILE_APP_ORIGIN: 'itda://',
    APPLE_REVOCATION_SECRET: 'test-only-apple-encryption-key-1234567890123456', ...envOverrides,
  };
  try {
    await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
    await pool.query(authSchema);
    for (const file of ['event-schema.sql', 'event-bulletin-import-schema.sql', 'account-schema.sql', 'retreat-schema.sql', 'team-news-schema.sql']) {
      await pool.query(await readFile(new URL(`../db/${file}`, import.meta.url), 'utf8'));
    }
    async function user(id, provider, role = 'user') {
      const token = `token-${id}-${randomUUID()}`;
      await pool.query('INSERT INTO "user" (id,name,email) VALUES ($1,$1,$2)', [id, `${id}@test.invalid`]);
      await pool.query('INSERT INTO "account" (id,"userId","providerId","accountId") VALUES ($1,$2,$3,$2)',
        [`account-${id}`, id, provider || 'kakao']);
      await pool.query('INSERT INTO app_users (user_id,name,role,privacy_policy_version,privacy_consented_at) VALUES ($1,$1,$2,$3,now())', [id, role, PRIVACY_VERSION]);
      if (role === 'admin') await pool.query("INSERT INTO admin_users (user_id,access_scope) VALUES ($1,'members')", [id]);
      await pool.query(`INSERT INTO "session" (id,"userId",token,"expiresAt","authVersion","authProviderId")
        VALUES ($1,$2,$3,now()+interval '1 day',1,$4)`, [`session-${id}`, id, token, provider]);
      return { id, token, cookie: sessionCookie(token) };
    }
    const request = (path, cookie, init = {}) => app.request(`http://localhost:8787${path}`, {
      ...init, headers: { ...(cookie ? { Cookie: cookie } : {}), ...init.headers },
    }, env);
    await run({ pool, user, request, env });
  } finally {
    await pool.end();
    await admin.query(`DROP SCHEMA ${schema} CASCADE`);
    await admin.end();
  }
}

async function denied(response, status, code) {
  assert.equal(response.status, status, await response.clone().text());
  assert.equal((await response.json()).code, code);
  assert.equal(response.headers.get('Cache-Control'), 'no-store');
}

test('news photo uploads replace one image, respect visibility and reject stale edits', { skip: !databaseUrl }, async () => {
  const objects = new Map();
  const bucket = {
    async put(key, bytes, { httpMetadata }) { objects.set(key, { bytes, httpMetadata }); },
    async get(key) {
      const object = objects.get(key);
      return object && { httpMetadata: object.httpMetadata, body: new Response(object.bytes).body };
    },
    async delete(key) { objects.delete(key); },
  };
  await fixture(async ({ pool, user, request }) => {
    await pool.query(await readFile(new URL('../db/event-sync-schema.sql', import.meta.url), 'utf8'));
    const admin = await user('photo-admin', 'google', 'admin');
    const member = await user('photo-member', 'kakao');
    const oldLinks = [{ label: '이전 안내', url: 'http://example.org/old' }];
    const { rows: [item] } = await pool.query(`INSERT INTO events (title,publication_status,external_links)
      VALUES ('셀 OT','published',$1) RETURNING id,version`, [JSON.stringify(oldLinks)]);
    const path = `/v1/admin/events/${item.id}`;
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aJbkAAAAASUVORK5CYII=', 'base64');
    const file = new File([png], 'poster.png', { type: 'image/png' });
    const save = (actor, expectedVersion, photo, fields = {}) => {
      const body = new FormData();
      body.append('event', JSON.stringify({ expectedVersion, ...fields }));
      body.append('photo', photo);
      return request(path, actor?.cookie, { method: 'PATCH', body });
    };
    const saved = async response => {
      assert.equal(response.status, 200, await response.clone().text());
      return (await response.json()).event;
    };

    await denied(await save(null, item.version, file), 401, 'UNAUTHENTICATED');
    await denied(await save(admin, item.version, new File(['bad'], 'poster.png', { type: 'image/png' })), 422, 'INVALID_MEDIA');
    const added = await saved(await save(admin, item.version, file, { description: '포스터 안내' }));
    assert.equal(added.version, item.version + 1);
    assert.equal(added.description, '포스터 안내');
    assert.deepEqual(added.externalLinks, oldLinks);
    assert.equal(objects.size, 1);
    const detail = await request(`/v1/events/${item.id}`);
    assert.equal((await detail.json()).event.photoPath, added.photoPath);
    const image = await request(added.photoPath);
    assert.equal(image.status, 200);
    assert.equal(image.headers.get('Content-Type'), 'image/png');
    assert.equal(image.headers.get('Cache-Control'), 'no-store');
    assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);
    await denied(await save(admin, item.version, file), 409, 'EVENT_CHANGED');
    assert.equal(objects.size, 1);

    const replaced = await saved(await save(admin, added.version, file, { visibility: 'members' }));
    assert.notEqual(replaced.photoPath, added.photoPath);
    assert.equal(objects.size, 1);
    await denied(await request(added.photoPath), 404, 'NOT_FOUND');
    await denied(await request(replaced.photoPath), 404, 'NOT_FOUND');
    await denied(await request(replaced.photoPath, member.cookie), 404, 'NOT_FOUND');
    await pool.query('UPDATE app_users SET is_member_verified=true WHERE user_id=$1', [member.id]);
    assert.equal((await request(replaced.photoPath, member.cookie)).status, 200);
    assert.equal((await request(replaced.photoPath.replace('/v1/events/', '/v1/admin/events/'), admin.cookie)).status, 200);

    const removed = await saved(await save(admin, replaced.version, ''));
    assert.equal(removed.photoPath, undefined);
    assert.equal(objects.size, 0);
    await denied(await request(replaced.photoPath, member.cookie), 404, 'NOT_FOUND');
  }, { MEDIA: bucket });
});

test('Good News records Google administrator approvals and replays concurrent imports without duplicating a bulletin item', { skip: !databaseUrl }, async () => fixture(async ({ pool, user, request }) => {
  await pool.query(await readFile(new URL('../db/event-sync-schema.sql', import.meta.url), 'utf8'));
  const first = await user('first-reviewer', 'google', 'admin');
  const second = await user('second-reviewer', 'google', 'admin');
  const member = await user('not-an-admin', 'google');
  const path = '/v1/admin/event-bulletin-imports';
  const item = { bulletinDate: '2026-12-06', sourceItem: '2027 모험원 모집' };
  const links = [{ label: '참여 신청', url: 'https://example.org/apply?group=youth' }, { label: '자료 보기', url: 'https://example.org/guide.pdf' }];
  const change = { kind: 'create', event: { title: '모험원 모집', category: 'recruitment', publicationStatus: 'published', externalLinks: links } };
  const lookup = `${path}?${new URLSearchParams(item)}`;
  const send = (actor, body) => request(path, actor?.cookie, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  await denied(await request(lookup), 401, 'UNAUTHENTICATED');
  await denied(await send(member, { ...item, change }), 403, 'FORBIDDEN');
  await denied(await send(first, { ...item, change, approvedBy: second.id }), 422, 'VALIDATION_ERROR');
  await denied(await send(first, { ...item, change: { ...change, event: { ...change.event, externalLinks: [
    { label: '잘못된 링크', url: 'javascript:alert(1)' },
  ] } } }), 422, 'VALIDATION_ERROR');
  assert.deepEqual(await (await request(lookup, first.cookie)).json(), { import: null });

  const actors = [first, second];
  const results = await Promise.all([
    send(first, { ...item, change }),
    send(second, { ...item, sourceItem: '２０２７ · 모험원  모집!', change: { event: change.event, kind: 'create' } }),
  ]);
  assert.deepEqual(results.map(response => response.status).sort(), [200, 201]);
  const winner = results.findIndex(response => response.status === 201);
  const saved = await results[winner].json();
  const replay = await results[1 - winner].json();
  assert.equal(saved.approval.approvedBy, actors[winner].id);
  assert.equal(saved.replayed, false);
  assert.deepEqual(replay, { ...saved, replayed: true });
  assert.equal((await pool.query('SELECT id FROM events')).rowCount, 1);

  const eventPath = `/v1/events/${saved.eventId}`;
  const { event: visible } = await (await request(eventPath)).json();
  assert.deepEqual(visible.externalLinks, links);
  assert.equal(visible.approval, undefined);
  assert.equal(visible.approvedBy, undefined);
  await denied(await send(first, { ...item, change: { ...change, event: { title: '다른 제목' } } }), 409, 'BULLETIN_ITEM_ALREADY_IMPORTED');
  await denied(await send(first, { ...item, change: { kind: 'update', eventId: randomUUID(), expectedVersion: 1, event: { title: '다른 행사' } } }),
    409, 'BULLETIN_ITEM_ALREADY_IMPORTED');

  const correction = { kind: 'update', eventId: saved.eventId, expectedVersion: saved.approval.eventVersion, event: { title: '모험원 대모집' } };
  const reviewed = await send(second, { ...item, change: correction });
  assert.equal(reviewed.status, 200, await reviewed.clone().text());
  const updated = await reviewed.json();
  assert.equal(updated.approval.approvedBy, second.id);
  assert.equal(updated.approval.eventVersion, saved.approval.eventVersion + 1);
  assert.deepEqual(await (await send(second, { ...item, change: correction })).json(), { ...updated, replayed: true });
  await denied(await send(first, { ...item, change: { ...correction, event: { externalLinks: [] } } }), 409, 'EVENT_CHANGED');
  const { event: corrected } = await (await request(eventPath)).json();
  assert.equal(corrected.title, '모험원 대모집');
  assert.deepEqual(corrected.externalLinks, links);
  const { import: history } = await (await request(lookup, first.cookie)).json();
  assert.equal(history.eventId, saved.eventId);
  assert.deepEqual(history.approvals, [updated.approval, saved.approval]);
  assert.ok(history.approvals.every(approval => Number.isFinite(Date.parse(approval.approvedAt))));
  const nextIssue = await send(first, { ...item, bulletinDate: '2026-12-13', change });
  assert.equal(nextIssue.status, 201, await nextIssue.clone().text());
  assert.notEqual((await nextIssue.json()).eventId, saved.eventId);
}));

test('PostgreSQL signup saves Kakao and Apple profiles atomically and queues verification for a peer group', { skip: !databaseUrl }, async () => fixture(async ({ pool, user, request }) => {
  const member = await user('signup-member', 'kakao');
  const guest = await user('signup-guest', 'kakao');
  const apple = await user('signup-apple', 'apple');
  const submit = (actor, body) => request('/v1/me/complete-profile', actor?.cookie, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const memberInput = { name: ' 김잇다 ', gender: 'male', peerGroup: '93또래', notChurchMember: false, memberInformationConsent: true };
  await denied(await submit(null, memberInput), 401, 'UNAUTHENTICATED');
  await denied(await submit(apple, memberInput), 422, 'VALIDATION_ERROR');
  await denied(await submit(member, { ...memberInput, gender: 'other' }), 422, 'VALIDATION_ERROR');
  await denied(await submit(member, { ...memberInput, peerGroup: '09또래' }), 422, 'VALIDATION_ERROR');
  await denied(await submit(member, { ...memberInput, notChurchMember: true }), 422, 'VALIDATION_ERROR');
  await denied(await submit(member, { ...memberInput, memberInformationConsent: false }), 422, 'VALIDATION_ERROR');
  await denied(await submit(member, { memberInformationConsent: true }), 422, 'VALIDATION_ERROR');
  const registration = () => request(`/v1/events/${randomUUID()}/registrations`, member.cookie, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ participantName: '김잇다', expectedEventVersion: 1, expectedRegistrationVersion: 0 }),
  });
  await denied(await registration(), 410, 'IN_APP_REGISTRATION_DISABLED');
  await pool.query("UPDATE app_users SET phone_number='01012345678' WHERE user_id=$1", [member.id]);
  const first = await submit(member, memberInput);
  assert.equal(first.status, 200, await first.clone().text());
  const { user: saved } = await first.json();
  assert.equal(saved.name, '김잇다');
  assert.equal(saved.gender, 'male');
  assert.equal(saved.peerGroup, '93또래');
  assert.equal(saved.signupCompleted, true);
  assert.equal(saved.memberInformationConsented, true);
  assert.equal(saved.phoneNumber, '01012345678');
  assert.equal(saved.isMemberVerified, false);
  assert.ok(saved.verificationRequestedAt);
  const retry = await submit(member, { ...memberInput, name: '재시도' });
  assert.deepEqual(await retry.json(), { user: saved });
  assert.deepEqual(await (await request('/v1/me', member.cookie)).json(), { user: saved });
  const second = await submit(guest, { name: ' 방문자 ', gender: 'female', peerGroup: null, notChurchMember: true, memberInformationConsent: true });
  assert.equal(second.status, 200, await second.clone().text());
  const { user: guestProfile } = await (await request('/v1/me', guest.cookie)).json();
  assert.equal(guestProfile.signupCompleted, true);
  assert.equal(guestProfile.peerGroup, null);
  assert.equal(guestProfile.verificationRequestedAt, null);
  await pool.query('UPDATE app_users SET member_information_consented_at=NULL WHERE user_id=$1', [guest.id]);
  const consentOnly = await submit(guest, { memberInformationConsent: true });
  assert.equal(consentOnly.status, 200, await consentOnly.clone().text());
  assert.deepEqual((await consentOnly.json()).user, { ...guestProfile, version: guestProfile.version + 1 });
  const verifyApple = (body) => request('/v1/me/member-verification', apple.cookie, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  await denied(await verifyApple({}), 422, 'MEMBER_INFORMATION_CONSENT_REQUIRED');
  const verifiedRequest = await verifyApple({ memberInformationConsent: true });
  assert.equal(verifiedRequest.status, 200, await verifiedRequest.clone().text());
  assert.equal((await verifiedRequest.json()).user.memberInformationConsented, true);
  const appleProfileResponse = await submit(apple, { ...memberInput, phoneNumber: '010-2345-6789' });
  assert.equal(appleProfileResponse.status, 200, await appleProfileResponse.clone().text());
  const { user: appleProfile } = await appleProfileResponse.json();
  assert.equal(appleProfile.name, '김잇다');
  assert.equal(appleProfile.gender, 'male');
  assert.equal(appleProfile.peerGroup, '93또래');
  assert.equal(appleProfile.phoneNumber, '01023456789');
  assert.equal(appleProfile.signupCompleted, true);
  const repeated = await submit(apple, { ...memberInput, name: '중복 입력', phoneNumber: '01099999999' });
  assert.deepEqual(await repeated.json(), { user: appleProfile });

  await pool.query('UPDATE app_users SET phone_number=NULL WHERE user_id=$1', [apple.id]);
  const supplemental = await submit(apple, { memberInformationConsent: true, phoneNumber: '010-4321-9876' });
  assert.equal(supplemental.status, 200, await supplemental.clone().text());
  assert.deepEqual((await supplemental.json()).user, { ...appleProfile, phoneNumber: '01043219876', version: appleProfile.version + 1 });
}));

test('release app links advertise the configured signing identities for the two login routes', async () => {
  const fingerprint = Array(32).fill('AB').join(':');
  const env = { ANDROID_APP_CERT_SHA256: fingerprint, APPLE_TEAM_ID: 'TESTTEAM', APPLE_BUNDLE_ID: 'com.gsmchyouth.itda' };
  const associations = path => app.request('https://example.test/.well-known/' + path, {}, env).then(r => r.json());
  const [android] = await associations('assetlinks.json');
  assert.deepEqual(android.target.sha256_cert_fingerprints, [fingerprint]);
  assert.equal(android.target.package_name, env.APPLE_BUNDLE_ID);
  const apple = await associations('apple-app-site-association');
  assert.deepEqual(apple.webcredentials.apps, ['TESTTEAM.com.gsmchyouth.itda']);
  assert.deepEqual(apple.applinks.details[0], { appIDs: ['TESTTEAM.com.gsmchyouth.itda'],
    components: [{ '/': '/auth/callback' }, { '/': '/auth/proof' }] });
});

test('Kakao callbacks opened in an Android browser let the same HTTPS result reach the installed app', async () => {
  const origin = 'https://itda-api.example.test';
  const env = { BETTER_AUTH_URL: origin };
  const headers = { 'User-Agent': 'Mozilla/5.0 (Linux; Android 15) Chrome/140.0', 'Sec-Fetch-Mode': 'navigate' };
  const code = '259b343a-17a0-4ab4-8914-45809e48a7a8';
  for (const [path, outcome] of [['/auth/callback', 'code=' + code], ['/auth/proof', 'linked=1'], ['/auth/proof', 'error=access_denied']]) {
    const response = await app.request(`${origin}${path}?${outcome}`, { headers }, env);
    assert.equal(response.status, 200);
    assert.match(response.headers.get('Content-Type'), /^text\/html/);
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
    assert.equal(response.headers.get('Referrer-Policy'), 'no-referrer');
    assert.equal(response.headers.get('Set-Cookie'), null);
    const page = await response.text();
    assert.ok(page.includes(`href="intent://itda-api.example.test${path}?${outcome}#Intent;scheme=https;package=com.gsmchyouth.itda;end"`));
  }
  for (const query of ['', 'code=malformed', 'code=' + code + '&code=' + code, 'error=%22%3E%3Cscript%3E', 'linked=1&next=https://example.net']) {
    const response = await app.request(`${origin}/auth/callback?${query}`, { headers }, env);
    const page = await response.text();
    assert.match(page, /카카오 인증을 다시 시작해 주세요/);
    assert.doesNotMatch(page, /intent:|example\.net|<script>/);
  }
  const desktop = await app.request(`${origin}/auth/callback?code=${code}`, {}, env);
  assert.doesNotMatch(await desktop.text(), /intent:|259b343a/);
});

test('public privacy, account deletion and support pages work without a database or app login', async () => {
  const env = { PRIVACY_OPERATOR_NAME: '잇다 <test>', PRIVACY_CONTACT_EMAIL: 'privacy@example.test' };
  const metadata = await app.request('http://localhost/v1/privacy', {}, env);
  assert.equal((await metadata.json()).version, PRIVACY_VERSION);
  const privacy = await app.request('http://localhost/privacy', {}, env);
  assert.equal(privacy.status, 200);
  const privacyPage = await privacy.text();
  assert.match(privacyPage, /잇다 &lt;test&gt;/);
  assert.match(privacyPage, /신청·취소 결과를 잇다가 받아 저장하지 않습니다/);
  assert.match(privacyPage, /https:\/\/sentry\.io\/privacy\//);
  assert.doesNotMatch(privacyPage, /수련회 답변을 삭제하고 진행 중인 신청을 취소/);
  const deletion = await app.request('http://localhost/account-deletion', {}, env);
  assert.equal(deletion.status, 200);
  assert.match(await deletion.text(), /mailto:privacy@example\.test/);
  const support = await app.request('http://localhost/support', {}, env);
  assert.equal(support.status, 200);
  const supportPage = await support.text();
  assert.match(supportPage, /mailto:privacy@example\.test/);
  assert.match(supportPage, /해당 신청 페이지의 안내/);
  assert.match(supportPage, /href="\/account-deletion"/);
});

test('PostgreSQL OAuth starts: Google admin and Kakao app flows preserve state without issuing an unverified session', { skip: !databaseUrl }, async () => fixture(async ({ pool, request, env }) => {
  Object.assign(env, { GOOGLE_CLIENT_ID: 'test-google-client', GOOGLE_CLIENT_SECRET: 'test-google-secret',
    KAKAO_CLIENT_ID: 'test-kakao-client', KAKAO_CLIENT_SECRET: 'test-kakao-secret' });
  for (const [provider, callbackURL, authorizationHost] of [
    ['google', 'http://localhost:5173/admin', 'accounts.google.com'],
    ['kakao', '/auth/callback', 'kauth.kakao.com'],
  ]) {
    const response = await request('/api/auth/sign-in/social', null, { method: 'POST',
      headers: { 'Content-Type': 'application/json', Origin: env.WEB_ORIGIN },
      body: JSON.stringify({ provider, callbackURL }),
    });
    assert.equal(response.status, 200, await response.clone().text());
    const authorization = new URL((await response.json()).url);
    assert.equal(authorization.hostname, authorizationHost);
    assert.ok(authorization.searchParams.get('state'));
    assert.ok(response.headers.get('Set-Cookie'));
  }
  const forged = await request('/api/auth/callback/google?code=not-a-real-code&state=not-issued');
  assert.ok(forged.status >= 300 && forged.status < 400);
  assert.equal((await pool.query('SELECT id FROM "user"')).rowCount, 0);
  assert.equal((await pool.query('SELECT id FROM "session"')).rowCount, 0);
}));

test('PostgreSQL privacy: active users must accept the current version and can start deletion before consent', { skip: !databaseUrl }, async () => fixture(async ({ pool, request, user }) => {
  const actor = await user('old-app-user', 'kakao');
  await pool.query("UPDATE app_users SET privacy_policy_version='old' WHERE user_id=$1", [actor.id]);
  await denied(await request('/v1/me', actor.cookie), 428, 'PRIVACY_CONSENT_REQUIRED');
  assert.equal((await request('/v1/events', actor.cookie)).status, 200);
  const headers = { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() };
  assert.equal((await request('/v1/me/delete/prepare', actor.cookie, { method: 'POST', headers, body: '{}' })).status, 201);
  const accept = (version, accepted = true, ageConfirmed = true) => request('/v1/me/privacy-consent', actor.cookie, {
    method: 'POST', headers, body: JSON.stringify({ version, accepted, ageConfirmed }),
  });
  await denied(await accept('old'), 409, 'PRIVACY_VERSION_CHANGED');
  assert.equal((await accept(PRIVACY_VERSION, false)).status, 422);
  assert.equal((await accept(PRIVACY_VERSION, true, false)).status, 422);
  assert.equal((await accept(PRIVACY_VERSION)).status, 200);
  const consent = (await pool.query('SELECT privacy_policy_version,privacy_consented_at FROM app_users WHERE user_id=$1', [actor.id])).rows[0];
  assert.equal(consent.privacy_policy_version, PRIVACY_VERSION);
  assert.ok(consent.privacy_consented_at instanceof Date);
  assert.equal((await accept(PRIVACY_VERSION)).status, 200);
  assert.deepEqual((await pool.query('SELECT privacy_policy_version,privacy_consented_at FROM app_users WHERE user_id=$1', [actor.id])).rows[0], consent);
  assert.equal((await request('/v1/me', actor.cookie)).status, 200);
}));

test('PostgreSQL Kakao: browser OAuth persists explicit consent and deletion unlinks the vendor account', { skip: !databaseUrl }, async (t) => fixture(async ({ pool, request, env }) => {
  Object.assign(env, { KAKAO_CLIENT_ID: 'test-kakao-client', KAKAO_CLIENT_SECRET: 'test-kakao-secret', KAKAO_ADMIN_KEY: 'test-kakao-admin-key' });
  const profileImage = 'http://t1.kakaocdn.net/account_images/default_profile.jpeg';
  let unlinked = false;
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (url === 'https://kauth.kakao.com/oauth/token') return Response.json({ access_token: 'test-kakao-token', token_type: 'bearer', expires_in: 3600 });
    if (url === 'https://kapi.kakao.com/v2/user/me') return Response.json({ id: 12345, kakao_account: {
      email: 'kakao@example.test', is_email_valid: true, is_email_verified: true,
      profile: { nickname: 'Kakao User', profile_image_url: profileImage, is_default_image: true },
    } });
    assert.equal(url, 'https://kapi.kakao.com/v1/user/unlink');
    assert.equal(init.headers.Authorization, `KakaoAK ${env.KAKAO_ADMIN_KEY}`);
    assert.equal(init.body.get('target_id'), '12345');
    unlinked = true;
    return Response.json({ id: 12345 });
  });
  const headers = { 'Content-Type': 'application/json' };
  const verifier = '91'.repeat(32);
  const challenge = createHash('sha256').update(verifier).digest('hex');
  async function login(version, ageConfirmed = true, transport = 'https') {
    const callbackURL = env.BETTER_AUTH_URL + '/auth/native-complete?screen=callback&transport=' + transport + '&action=login&challenge=' + challenge;
    const start = await request('/api/auth/sign-in/social', null, { method: 'POST', headers, body: JSON.stringify({
      provider: 'kakao', callbackURL, additionalData: version ? { privacyConsentVersion: version, ageConfirmed } : {},
    }) });
    if (start.status !== 200) return start;
    const state = new URL((await start.json()).url).searchParams.get('state');
    const proxy = new URL('/api/auth/expo-authorization-proxy', env.BETTER_AUTH_URL);
    proxy.searchParams.set('authorizationURL', 'https://kauth.kakao.com/oauth/authorize?state=' + state);
    const browser = await request(proxy.pathname + proxy.search);
    assert.equal(browser.status, 302);
    const stateCookie = browser.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ');
    return request('/api/auth/callback/kakao?code=test-kakao-code&state=' + state, stateCookie);
  }
  assert.equal((await login()).status, 302);
  const unconfirmedAge = await login(PRIVACY_VERSION, false);
  assert.equal(unconfirmedAge.status, 400);
  assert.equal((await unconfirmedAge.json()).code, 'PRIVACY_CONSENT_REQUIRED');
  assert.equal((await pool.query('SELECT id FROM "user"')).rowCount, 0);
  const finish = await login(PRIVACY_VERSION);
  assert.equal(finish.status, 302, await finish.clone().text());
  const redirect = new URL(finish.headers.get('Location'));
  assert.equal(redirect.pathname, '/auth/callback');
  assert.deepEqual([...redirect.searchParams.keys()], ['code']);
  assert.equal(finish.headers.has('Set-Cookie'), false);
  const code = redirect.searchParams.get('code');
  const exchange = proof => request('/api/auth/native-exchange', null, { method: 'POST', headers, body: JSON.stringify({ verifier: proof, code }) });
  assert.equal((await exchange('ab'.repeat(32))).status, 401);
  const responses = await Promise.all([exchange(verifier), exchange(verifier)]);
  assert.deepEqual(responses.map(r => r.status).sort(), [200, 401]);
  const cookie = responses.find(r => r.ok).headers.getSetCookie()[0].split(';')[0];
  const returning = await login(undefined, true, 'scheme');
  const returningRedirect = new URL(returning.headers.get('Location'));
  assert.equal(returningRedirect.protocol, 'itda:');
  assert.equal(returningRedirect.hostname, 'auth');
  assert.equal(returningRedirect.pathname, '/callback');
  assert.deepEqual([...returningRedirect.searchParams.keys()], ['code']);
  assert.equal(returning.headers.has('Set-Cookie'), false);
  const returningCode = returningRedirect.searchParams.get('code');
  const second = await request('/api/auth/native-exchange', null, { method: 'POST', headers, body: JSON.stringify({ verifier, code: returningCode }) });
  assert.equal(second.status, 200);
  const secondCookie = second.headers.getSetCookie()[0].split(';')[0];
  assert.notEqual(secondCookie, cookie);
  assert.equal((await request('/v1/me', secondCookie)).status, 200);
  assert.equal((await request('/api/auth/sign-out', secondCookie, { method: 'POST', headers: { ...headers, 'expo-origin': 'itda://' }, body: '{}' })).status, 200);
  await denied(await request('/v1/me', secondCookie), 401, 'UNAUTHENTICATED');
  const tokens = (await pool.query('SELECT "accessToken","refreshToken","idToken" FROM account')).rows[0];
  assert.deepEqual(tokens, { accessToken: null, refreshToken: null, idToken: null });
  const profile = await request('/v1/me', cookie);
  assert.equal(profile.status, 200);
  assert.equal((await profile.json()).user.profileImageUrl, profileImage.replace('http:', 'https:'));
  const prepare = await request('/v1/me/delete/prepare', cookie, { method: 'POST', headers: { ...headers,
    'Idempotency-Key': randomUUID() }, body: '{}' });
  assert.equal(prepare.status, 201, await prepare.clone().text());
  const { id, operationToken } = await prepare.json();
  const operationHeaders = { ...headers, 'X-Account-Operation-Token': operationToken, 'Idempotency-Key': randomUUID() };
  const preview = await request(`/v1/me/delete/${id}/preview`, cookie, { headers: operationHeaders });
  const { snapshotHash } = await preview.json();
  const deletion = await request(`/v1/me/delete/${id}/confirm`, cookie, { method: 'POST', headers: operationHeaders,
    body: JSON.stringify({ snapshotHash, confirmed: true }) });
  assert.equal(deletion.status, 200, await deletion.clone().text());
  assert.equal(unlinked, true);
  await denied(await request('/v1/me', cookie), 401, 'UNAUTHENTICATED');
  assert.equal((await pool.query('SELECT id FROM account')).rowCount, 0);
}));

test('PostgreSQL Apple: verified native login stores consent and a revocable credential without collecting email', { skip: !databaseUrl }, async (t) => fixture(async ({ pool, request, env }) => {
  const developer = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const issuer = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const nonce = randomUUID();
  const issue = (subject) => {
    const encode = value => Buffer.from(JSON.stringify(value)).toString('base64url');
    const iat = Math.floor(Date.now() / 1000);
    const token = `${encode({ alg: 'RS256', kid: 'test-issuer-key' })}.${encode({ iss: 'https://appleid.apple.com', sub: subject,
      aud: env.APPLE_BUNDLE_ID, iat, exp: iat + 600, nonce, email: 'private@example.test' })}`;
    return `${token}.${sign('RSA-SHA256', Buffer.from(token), issuer.privateKey).toString('base64url')}`;
  };
  Object.assign(env, { APPLE_BUNDLE_ID: 'com.gsmchyouth.itda', APPLE_TEAM_ID: 'TESTTEAM', APPLE_KEY_ID: 'TESTKEY',
    APPLE_PRIVATE_KEY: developer.privateKey.export({ type: 'pkcs8', format: 'pem' }) });
  const token = issue('native-only-subject');
  let revoked = '';
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    assert.ok(url.startsWith('https://appleid.apple.com/auth/'), url);
    if (url.endsWith('/keys')) return Response.json({ keys: [{ ...issuer.publicKey.export({ format: 'jwk' }), kid: 'test-issuer-key', alg: 'RS256' }] });
    assert.equal(init.body.get('client_id'), env.APPLE_BUNDLE_ID);
    assert.ok(init.body.get('client_secret'));
    if (url.endsWith('/token')) return Response.json({ id_token: init.body.get('code') === 'wrong-subject-code' ? issue('another-subject') : token,
      refresh_token: 'private-test-refresh-token' });
    assert.ok(url.endsWith('/revoke'));
    revoked = init.body.get('token');
    return new Response(null, { status: 200 });
  });
  const headers = { 'Content-Type': 'application/json', 'Idempotency-Key': randomUUID() };
  const post = (path, body, cookie = null, extraHeaders = {}) => request(path, cookie, {
    method: 'POST', headers: { ...headers, ...extraHeaders }, body: JSON.stringify(body),
  });
  const login = (code, version, expectedNonce = nonce, ageConfirmed = true) => post('/api/auth/sign-in/social', { provider: 'apple',
    callbackURL: 'itda://auth/callback', idToken: { token, nonce: expectedNonce, accessToken: 'untrusted-token',
      ...(code === 'valid-code' ? { user: { name: { firstName: 'Apple', lastName: 'Tester' } } } : {}) },
    additionalData: { appleAuthorizationCode: code, ...(version ? { privacyConsentVersion: version, ageConfirmed } : {}) },
  });
  assert.equal((await login('wrong-subject-code', PRIVACY_VERSION)).status, 401);
  assert.equal((await login('valid-code', PRIVACY_VERSION, randomUUID())).status, 401);
  assert.ok((await login('valid-code')).status >= 400);
  const unconfirmedAge = await login('valid-code', PRIVACY_VERSION, nonce, false);
  assert.equal(unconfirmedAge.status, 400);
  assert.equal((await unconfirmedAge.json()).code, 'PRIVACY_CONSENT_REQUIRED');
  assert.equal((await pool.query('SELECT id FROM "user"')).rowCount, 0);
  const loggedIn = await login('valid-code', PRIVACY_VERSION);
  assert.equal(loggedIn.status, 200, await loggedIn.clone().text());
  const client = await loggedIn.json();
  const cookie = sessionCookie(client.token);
  const returning = await login('returning-code');
  assert.equal(returning.status, 200);
  const secondLogin = await returning.json();
  assert.equal(secondLogin.user.id, client.user.id);
  assert.equal((await (await request('/v1/me', sessionCookie(secondLogin.token))).json()).user.name, 'Apple Tester');
  assert.notEqual(secondLogin.token, client.token);
  const account = (await pool.query('SELECT * FROM "account"')).rows[0];
  assert.equal(account.idToken, null);
  assert.equal(account.accessToken, null);
  assert.match(account.appleRevocationToken, /^v2:/);
  assert.equal(account.refreshToken, null);
  // Simulate an existing Apple grant encrypted under the signing key used before cutover.
  const oldKey = 'previous-signing-key-for-the-isolated-migration-test';
  const legacyToken = await symmetricEncrypt({ key: 'itda:apple-revocation:v1:' + oldKey, data: 'existing-apple-grant' });
  await pool.query('UPDATE account SET "appleRevocationToken"=$1,"accessToken"=$2 WHERE id=$3', [legacyToken, 'old-access-token', account.id]);
  const connection = await pool.connect();
  try {
    await assert.rejects(migrateCredentials(connection, env.BETTER_AUTH_SECRET, env.APPLE_REVOCATION_SECRET));
    assert.equal((await connection.query('SELECT "accessToken" FROM account')).rows[0].accessToken, 'old-access-token');
    assert.deepEqual(await migrateCredentials(connection, oldKey, env.APPLE_REVOCATION_SECRET), { migrated: 1, cleared: 1 });
    assert.deepEqual(await migrateCredentials(connection, oldKey, env.APPLE_REVOCATION_SECRET), { migrated: 0, cleared: 0 });
  } finally { connection.release(); }
  assert.match(client.user.email, /^apple-.*@apple\.itda\.invalid$/);
  assert.equal((await request('/v1/me', cookie)).status, 200);
  await denied(await request('/v1/admin/me', cookie), 403, 'GOOGLE_LOGIN_REQUIRED');
  const prepared = await post('/v1/me/delete/prepare', {}, cookie);
  assert.equal(prepared.status, 201, await prepared.clone().text());
  const { id, operationToken } = await prepared.json();
  const proofHeaders = { 'X-Account-Operation-Token': operationToken };
  const preview = await request(`/v1/me/delete/${id}/preview`, cookie, { headers: proofHeaders });
  const { snapshotHash } = await preview.json();
  const removed = await post(`/v1/me/delete/${id}/confirm`, { snapshotHash, confirmed: true }, cookie, proofHeaders);
  assert.equal(removed.status, 200, await removed.clone().text());
  assert.equal((await removed.json()).appleManualRevocation, false);
  assert.equal(revoked, 'existing-apple-grant');
  await denied(await request('/v1/me', sessionCookie(secondLogin.token)), 401, 'UNAUTHENTICATED');
  await denied(await request('/v1/me', cookie), 401, 'UNAUTHENTICATED');
  assert.equal((await pool.query('SELECT id FROM "account"')).rowCount, 0);
}));

test('PostgreSQL API: verified session provider and database role protect every access surface', { skip: !databaseUrl }, async (t) => fixture(async ({ pool, user, request }) => {
  const kakao = await user('kakao-user', 'kakao');
  const kakaoAdmin = await user('kakao-admin', 'kakao', 'admin');
  const google = await user('google-user', 'google');
  const googleAdmin = await user('google-admin', 'google', 'admin');
  const legacy = await user('legacy-admin', '', 'admin');
  const apple = await user('apple-user', 'apple');

  await t.test('Kakao and Apple users can read their profile while Google sessions use the separate account-proof endpoint', async () => {
    assert.equal((await request('/v1/me', kakao.cookie)).status, 200);
    assert.equal((await request('/v1/me/registrations', kakao.cookie)).status, 200);
    assert.equal((await request('/v1/me/retreats/nehemiah-winter/registration', kakao.cookie)).status, 200);
    assert.equal((await request('/v1/me/registrations', apple.cookie)).status, 200);
    for (const actor of [google, googleAdmin, legacy]) {
      await denied(await request('/v1/me', actor.cookie), 403, 'APP_LOGIN_REQUIRED');
      await denied(await request('/v1/me/registrations', actor.cookie), 403, 'APP_LOGIN_REQUIRED');
    }
    const proof = await request('/v1/account/session', google.cookie);
    assert.equal(proof.status, 200);
    assert.equal((await proof.json()).user.id, google.id);
  });

  await t.test('Google plus admin approval is required on root and mounted admin routes', async () => {
    for (const path of ['/v1/admin/me', '/v1/admin/users', '/v1/admin/events']) {
      for (const actor of [kakao, kakaoAdmin, legacy]) {
        await denied(await request(path, actor.cookie), 403, 'GOOGLE_LOGIN_REQUIRED');
      }
      await denied(await request(path, google.cookie), 403, 'FORBIDDEN');
      assert.equal((await request(path, googleAdmin.cookie)).status, 200, path);
    }
    await pool.query("UPDATE app_users SET role='user',version=version+1 WHERE user_id=$1", [googleAdmin.id]);
    await denied(await request('/v1/admin/me', googleAdmin.cookie), 403, 'FORBIDDEN');
  });

  await t.test('forged, expired, deleted and auth-version-revoked cookies cannot access user APIs', async () => {
    await denied(await request('/v1/me', `better-auth.session_token=${encodeURIComponent(kakao.token + '.forged')}`), 401, 'UNAUTHENTICATED');
    const expired = await user('expired', 'kakao');
    await pool.query('UPDATE "session" SET "expiresAt"=now()-interval \'1 minute\' WHERE "userId"=$1', [expired.id]);
    await denied(await request('/v1/me', expired.cookie), 401, 'UNAUTHENTICATED');
    const deleted = await user('deleted-session', 'kakao');
    await pool.query('DELETE FROM "session" WHERE "userId"=$1', [deleted.id]);
    await denied(await request('/v1/me', deleted.cookie), 401, 'UNAUTHENTICATED');
    const revoked = await user('revoked', 'kakao');
    await pool.query('UPDATE app_users SET auth_version=auth_version+1 WHERE user_id=$1', [revoked.id]);
    await denied(await request('/v1/me', revoked.cookie), 401, 'SESSION_EXPIRED');
  });

  await t.test('a Kakao session with an admin role still obeys user registration ownership and attendance locks', async () => {
    const eventId = (await pool.query("INSERT INTO events(title,publication_status) VALUES ('Ownership test','published') RETURNING id")).rows[0].id;
    const other = (await pool.query('INSERT INTO registrations(event_id,user_id,participant_name) VALUES ($1,$2,$2) RETURNING id,version',
      [eventId, kakao.id])).rows[0];
    const own = (await pool.query("INSERT INTO registrations(event_id,user_id,participant_name,attendance_status) VALUES ($1,$2,$2,'present') RETURNING id,version",
      [eventId, kakaoAdmin.id])).rows[0];
    for (const method of ['DELETE', 'PATCH']) {
      const body = (registration) => JSON.stringify({ expectedVersion: registration.version,
        ...(method === 'PATCH' ? { participantName: 'Attempted correction' } : {}) });
      await denied(await request(`/v1/me/registrations/${other.id}`, kakaoAdmin.cookie, {
        method, headers: { 'Content-Type': 'application/json' }, body: body(other),
      }), 403, 'FORBIDDEN');
      await denied(await request(`/v1/me/registrations/${own.id}`, kakaoAdmin.cookie, {
        method, headers: { 'Content-Type': 'application/json' }, body: body(own),
      }), 409, 'ATTENDANCE_LOCKED');
    }
    assert.equal((await pool.query('SELECT status FROM registrations WHERE id=$1', [other.id])).rows[0].status, 'confirmed');
  });

  await t.test('admin grants require a Google identity and atomically update existing or new app membership', async () => {
    const grantSql = (await readFile(new URL('../db/grant-admin.sql', import.meta.url), 'utf8'))
      .replaceAll(":'admin_email'", '$1');
    const target = await user('grant-existing', 'google');
    const before = (await pool.query('SELECT version FROM app_users WHERE user_id=$1', [target.id])).rows[0].version;
    assert.equal((await pool.query(grantSql, [`${target.id}@test.invalid`])).rowCount, 1);
    const granted = (await pool.query('SELECT role,version FROM app_users WHERE user_id=$1', [target.id])).rows[0];
    assert.deepEqual(granted, { role: 'admin', version: before + 1 });
    assert.equal((await pool.query('SELECT user_id FROM admin_users WHERE user_id=$1', [target.id])).rowCount, 1);
    await pool.query(grantSql, [`${target.id}@test.invalid`]);
    assert.deepEqual((await pool.query('SELECT role,version FROM app_users WHERE user_id=$1', [target.id])).rows[0], granted);
    const fresh = await user('grant-new-member', 'google');
    await pool.query('DELETE FROM app_users WHERE user_id=$1', [fresh.id]);
    assert.equal((await pool.query(grantSql, [`${fresh.id}@test.invalid`])).rowCount, 1);
    assert.equal((await pool.query('SELECT role FROM app_users WHERE user_id=$1', [fresh.id])).rows[0].role, 'admin');
    const inactive = await user('grant-inactive', 'google');
    await pool.query("UPDATE app_users SET status='deleting' WHERE user_id=$1", [inactive.id]);
    for (const id of [inactive.id, kakao.id]) {
      assert.equal((await pool.query(grantSql, [`${id}@test.invalid`])).rowCount, 0);
      assert.equal((await pool.query('SELECT user_id FROM admin_users WHERE user_id=$1', [id])).rowCount, 0);
      assert.equal((await pool.query('SELECT role FROM app_users WHERE user_id=$1', [id])).rows[0].role, 'user');
    }
  });

  await t.test('public events ignore admin role for drafts and member-only visibility', async () => {
    const draft = (await pool.query("INSERT INTO events(title,publication_status) VALUES ('Private draft','draft') RETURNING id")).rows[0].id;
    const members = (await pool.query("INSERT INTO events(title,publication_status,visibility) VALUES ('Members only','published','members') RETURNING id")).rows[0].id;
    assert.equal((await request('/v1/events')).status, 200);
    for (const actor of [kakaoAdmin, googleAdmin]) {
      assert.equal((await request(`/v1/events/${draft}`, actor.cookie)).status, 404);
      assert.equal((await request(`/v1/events/${members}`, actor.cookie)).status, 404);
    }
  });
}));

test('Google administrators can find, edit, hide and republish registered news', { skip: !databaseUrl }, async () => fixture(async ({ pool, user, request }) => {
  await pool.query(await readFile(new URL('../db/event-sync-schema.sql', import.meta.url), 'utf8'));
  const admin = await user('news-editor', 'google', 'admin');
  const path = '/v1/admin/events';
  const { rows: [older, target] } = await pool.query(`INSERT INTO events(title,description,location,publication_status,created_at) VALUES
    ('%_ 안내','','','hidden',now()-interval '1 day'),
    ('등록된 소식','자료 %_ 포함','예배실','hidden',now()),
    ('다른 소식','일반 공지','예배실','hidden',now()),
    ('공개 소식','','장소 %_','published',now()) RETURNING id,version`);
  const filters = new URLSearchParams({ search: '%_', publicationStatus: 'hidden', limit: '1' });
  const listed = await request(`${path}?${filters}`, admin.cookie);
  assert.equal(listed.status, 200, await listed.clone().text());
  const first = await listed.json();
  assert.deepEqual(first.items.map(item => item.id), [target.id]);
  assert.equal(first.nextCursor, target.id);
  filters.set('cursor', first.nextCursor);
  const second = await request(`${path}?${filters}`, admin.cookie).then(result => result.json());
  assert.deepEqual(second.items.map(item => item.id), [older.id]);
  assert.equal(second.nextCursor, null);

  const update = (body) => request(`${path}/${target.id}`, admin.cookie, {
    method: 'PATCH', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' }, body: JSON.stringify(body),
  });
  const details = { title: '수정된 소식', description: '바뀐 본문', startsAt: '2027-01-03T10:00:00+09:00',
    endsAt: '2027-01-03T11:00:00+09:00', hashtags: ['믿음의 모험', '셀'], externalLinks: [{ label: '참여 신청', url: 'https://example.org/apply' }] };
  const publicPath = `/v1/events/${target.id}`;
  assert.equal((await request(publicPath)).status, 404);
  const published = await update({ ...details, expectedVersion: target.version, publicationStatus: 'published' });
  assert.equal(published.status, 200, await published.clone().text());
  const publicEvent = (await request(publicPath).then(result => result.json())).event;
  assert.equal(publicEvent.title, details.title);
  assert.equal(publicEvent.description, details.description);
  assert.deepEqual(publicEvent.externalLinks, details.externalLinks);
  assert.deepEqual(publicEvent.hashtags, details.hashtags);
  await denied(await update({ expectedVersion: publicEvent.version, hashtags: ['새 태그'] }), 422, 'VALIDATION_ERROR');
  await denied(await update({ expectedVersion: publicEvent.version, hashtags: ['셀', '셀'] }), 422, 'VALIDATION_ERROR');
  assert.equal(publicEvent.startsAt, '2027-01-03T01:00:00.000Z');
  assert.equal(publicEvent.endsAt, '2027-01-03T02:00:00.000Z');
  await denied(await update({ expectedVersion: target.version, publicationStatus: 'hidden' }), 409, 'EVENT_CHANGED');
  const hidden = await update({ expectedVersion: publicEvent.version, publicationStatus: 'hidden' });
  assert.equal(hidden.status, 200);
  assert.deepEqual((await hidden.json()).event.hashtags, details.hashtags);
  assert.equal((await request(publicPath)).status, 404);
}));

test('Deleting news removes it from admin and public reads while keeping linked history', { skip: !databaseUrl }, async () => fixture(async ({ pool, user, request }) => {
  await pool.query(await readFile(new URL('../db/event-sync-schema.sql', import.meta.url), 'utf8'));
  const admin = await user('archive-admin', 'google', 'admin');
  const guest = await user('archive-guest', 'google');
  const { id, version } = (await pool.query(`INSERT INTO events (title,publication_status)
    VALUES ('삭제 검증','published') RETURNING id,version`)).rows[0];
  await pool.query('INSERT INTO registrations(user_id,event_id,participant_name) VALUES ($1,$2,$3)', [guest.id, id, '참가자']);
  await pool.query(`INSERT INTO event_bulletin_imports(bulletin_date,source_item,item_key,event_id)
    VALUES ('2026-12-06','삭제 검증','삭제검증',$1)`, [id]);

  const path = `/v1/admin/events/${id}`;
  const send = (url, expectedVersion, cookie = admin.cookie, method = 'POST', fields = {}) => request(url, cookie, {
    method, headers: { Origin: 'http://localhost:5173', 'Content-Type': 'application/json' },
    body: JSON.stringify({ expectedVersion, ...fields }),
  });
  await denied(await send(`${path}/archive`, version, guest.cookie), 403, 'FORBIDDEN');
  assert.equal((await send(path, version, admin.cookie, 'DELETE')).status, 200);
  const hidden = (await request('/v1/admin/events?publicationStatus=hidden', admin.cookie).then(response => response.json())).items;
  assert.deepEqual(hidden.map(item => item.id), [id]);
  assert.equal((await send(path, hidden[0].version, admin.cookie, 'PATCH', { publicationStatus: 'published' })).status, 200);
  assert.equal((await request(`/v1/events/${id}`)).status, 200);
  await denied(await send(`${path}/archive`, version), 409, 'EVENT_CHANGED');
  const deleted = await send(`${path}/archive`, version + 2);
  assert.equal(deleted.status, 200, await deleted.clone().text());
  assert.deepEqual(await deleted.json(), { deleted: true });
  assert.equal((await send(`${path}/archive`, version + 2)).status, 200);
  const archived = (await pool.query('SELECT deleted_at,publication_status,version FROM events WHERE id=$1', [id])).rows[0];
  assert.ok(archived.deleted_at);
  assert.equal(archived.publication_status, 'hidden');
  assert.equal(archived.version, version + 3);
  assert.equal((await request(path, admin.cookie)).status, 404);
  assert.equal((await request(`/v1/events/${id}`)).status, 404);
  assert.equal((await request('/v1/events').then(response => response.json())).items.length, 0);
  assert.equal((await request('/v1/admin/events?publicationStatus=hidden', admin.cookie).then(response => response.json())).items.length, 0);
  assert.equal((await send(path, archived.version, admin.cookie, 'PATCH', { publicationStatus: 'published' })).status, 404);
  assert.equal((await pool.query('SELECT 1 FROM registrations WHERE event_id=$1', [id])).rowCount, 1);
  assert.equal((await pool.query('SELECT 1 FROM event_bulletin_imports WHERE event_id=$1', [id])).rowCount, 1);
}));

test('PostgreSQL API: only explicitly approved Google accounts receive scoped access', { skip: !databaseUrl }, async (t) => fixture(async ({ pool, user, request, env }) => {
  const google = await user('pending-google', 'google');
  for (const mode of [undefined, 'automatic', 'approval']) {
    env.ADMIN_REGISTRATION_MODE = mode;
    await denied(await request('/v1/admin/me', google.cookie), 403, 'FORBIDDEN');
    assert.equal((await pool.query('SELECT 1 FROM admin_users WHERE user_id=$1', [google.id])).rowCount, 0);
  }
  await pool.query("UPDATE app_users SET role='admin' WHERE user_id=$1", [google.id]);
  await pool.query('INSERT INTO admin_users(user_id) VALUES($1)', [google.id]);
  await denied(await request('/v1/admin/me', google.cookie), 403, 'FORBIDDEN');
  await pool.query("UPDATE admin_users SET access_scope='content' WHERE user_id=$1", [google.id]);
  assert.equal((await request('/v1/admin/events', google.cookie)).status, 200);
  await denied(await request('/v1/admin/users', google.cookie), 403, 'MEMBER_ADMIN_REQUIRED');
  await pool.query("UPDATE admin_users SET access_scope='members' WHERE user_id=$1", [google.id]);
  const directory = await request('/v1/admin/users', google.cookie);
  assert.equal(directory.status, 200);
  assert.deepEqual(Object.keys((await directory.json()).items[0]).sort(),
    ['id', 'name', 'role', 'isMemberVerified', 'verificationRequestedAt', 'createdAt'].sort());

  await t.test('a linked Google account does not turn a Kakao login into an administrator', async () => {
    const kakao = await user('automatic-kakao', 'kakao');
    await pool.query('INSERT INTO "account" (id,"userId","providerId","accountId") VALUES ($1,$2,\'google\',$1)',
      ['linked-google', kakao.id]);
    await denied(await request('/v1/admin/me', kakao.cookie), 403, 'GOOGLE_LOGIN_REQUIRED');
    const profile = await request('/v1/me', kakao.cookie);
    assert.equal(profile.status, 200);
    assert.equal((await profile.json()).user.role, 'user');
    assert.equal((await pool.query('SELECT user_id FROM admin_users WHERE user_id=$1', [kakao.id])).rowCount, 0);
  });

  await t.test('inactive, expired and revoked Google sessions never receive an automatic grant', async () => {
    for (const [id, change, code] of [
      ['automatic-inactive', "UPDATE app_users SET status='deleting' WHERE user_id=$1", 'ACCOUNT_UNAVAILABLE'],
      ['automatic-revoked', 'UPDATE app_users SET auth_version=auth_version+1 WHERE user_id=$1', 'SESSION_EXPIRED'],
      ['automatic-expired', 'UPDATE "session" SET "expiresAt"=now()-interval \'1 minute\' WHERE "userId"=$1', 'UNAUTHENTICATED'],
    ]) {
      const actor = await user(id, 'google');
      await pool.query(change, [actor.id]);
      await denied(await request('/v1/admin/me', actor.cookie), 401, code);
      assert.equal((await pool.query('SELECT role FROM app_users WHERE user_id=$1', [actor.id])).rows[0].role, 'user');
      assert.equal((await pool.query('SELECT user_id FROM admin_users WHERE user_id=$1', [actor.id])).rowCount, 0);
    }
  });

  await t.test('approval mode stops new grants and preserves already registered administrators', async () => {
    env.ADMIN_REGISTRATION_MODE = 'approval';
    const pending = await user('approval-pending', 'google');
    await denied(await request('/v1/admin/me', pending.cookie), 403, 'FORBIDDEN');
    assert.equal((await pool.query('SELECT role FROM app_users WHERE user_id=$1', [pending.id])).rows[0].role, 'user');
    assert.equal((await pool.query('SELECT user_id FROM admin_users WHERE user_id=$1', [pending.id])).rowCount, 0);
    assert.equal((await request('/v1/admin/me', google.cookie)).status, 200);
    await pool.query('DELETE FROM admin_users WHERE user_id=$1', [google.id]);
    await denied(await request('/v1/admin/me', google.cookie), 403, 'FORBIDDEN');
  });
}, { ADMIN_REGISTRATION_MODE: undefined }));

test('Ministry team edits are administrator-only, versioned, and publish at most five ordered photos', { skip: !databaseUrl }, async () => fixture(async ({ pool, user, request }) => {
  await pool.query(await readFile(new URL('../db/ministry-schema.sql', import.meta.url), 'utf8'));
  const admin = await user('team-editor', 'google', 'admin');
  const member = await user('team-member', 'kakao');
  const publicPath = '/v1/ministries';
  const initial = (await request(publicPath).then(result => result.json())).teams[0];
  assert.equal(initial.id, 'worship');
  const photoIds = (await pool.query(`INSERT INTO media_assets (object_key,content_type,size_bytes,alt_text)
    SELECT gen_random_uuid() || '.jpg','image/jpeg',1,'팀 사진' FROM generate_series(1,6) RETURNING id`)).rows.map(row => row.id);
  const path = '/v1/admin/ministries/worship';
  const input = { description: '수정한 소개', subteams: [['찬양팀', '수정한 내용']],
    applicationUrl: 'https://example.org/apply', photoIds: photoIds.slice(0, 5).reverse(), expectedVersion: initial.version };
  const save = (cookie, body = input) => request(path, cookie, {
    method: 'PUT', headers: { 'Content-Type': 'application/json', Origin: 'http://localhost:5173' }, body: JSON.stringify(body),
  });
  await denied(await save(member.cookie), 403, 'GOOGLE_LOGIN_REQUIRED');
  await denied(await save(admin.cookie, { ...input, photoIds }), 422, 'VALIDATION_ERROR');
  const saved = await save(admin.cookie);
  assert.equal(saved.status, 200, await saved.clone().text());
  const team = (await request(publicPath).then(result => result.json())).teams[0];
  assert.equal(team.description, input.description);
  assert.equal(team.applicationUrl, input.applicationUrl);
  assert.deepEqual(team.subteams, input.subteams);
  assert.deepEqual(team.photos.map(photo => photo.id), input.photoIds);
  await denied(await save(admin.cookie), 409, 'MINISTRY_CHANGED');
  await denied(await save(admin.cookie, { ...input, expectedVersion: team.version, photoIds: [randomUUID()] }), 422, 'INVALID_MEDIA');
  assert.deepEqual((await request(publicPath).then(result => result.json())).teams[0], team);
}, { PUBLIC_MEDIA_BASE_URL: 'https://example.org/v1/media' }));

test('team news is public and leaders can change only the news they authored', { skip: !databaseUrl }, async () => fixture(async ({ pool, user, request }) => {
  const admin = await user('news-admin', 'google', 'admin');
  const leader = await user('news-owner', 'google', 'admin');
  const other = await user('news-other', 'google', 'leader');
  const googleMember = await user('news-member', 'google');
  const kakaoLeader = await user('news-kakao', 'kakao', 'leader');
  const grantSql = (await readFile(new URL('../db/grant-leader.sql', import.meta.url), 'utf8'))
    .replaceAll(":'leader_email'", '$1');
  assert.equal((await pool.query(grantSql, [`${kakaoLeader.id}@test.invalid`])).rowCount, 0);
  assert.deepEqual((await pool.query(grantSql, [`${leader.id}@test.invalid`])).rows, [{ user_id: leader.id, role: 'leader' }]);
  assert.equal((await pool.query('SELECT 1 FROM admin_users WHERE user_id=$1', [leader.id])).rowCount, 0);
  assert.deepEqual(await (await request('/v1/admin/access', leader.cookie)).json(), { userId: leader.id, role: 'leader' });
  assert.equal((await pool.query('SELECT 1 FROM admin_users WHERE user_id=$1', [leader.id])).rowCount, 0);
  await denied(await request('/v1/admin/me', leader.cookie), 403, 'FORBIDDEN');
  for (const path of ['/v1/admin/users', '/v1/admin/events', '/v1/admin/bulletins']) {
    await denied(await request(path, leader.cookie), 403, 'FORBIDDEN');
  }
  await denied(await request('/v1/admin/access', googleMember.cookie), 403, 'FORBIDDEN');
  await denied(await request('/v1/admin/news', kakaoLeader.cookie), 403, 'GOOGLE_LOGIN_REQUIRED');
  assert.equal((await request('/v1/admin/access', admin.cookie)).status, 200);

  const input = { title: '예배팀 새 소식', category: '예배', description: '함께 기도해요', contact: '예배팀 담당자',
    applicationUrl: 'https://example.test/apply', startsOn: '2026-12-03', endsOn: '2026-12-06' };
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jcV0AAAAASUVORK5CYII=', 'base64');
  const file = new File([png], 'news.png', { type: 'image/png' });
  const write = (actor, values, files = [], id) => {
    const body = new FormData();
    body.set('news', JSON.stringify(values));
    for (const image of files) body.append('image', image);
    return request(`/v1/admin/news${id ? `/${id}` : ''}`, actor?.cookie, { method: id ? 'PATCH' : 'POST', body });
  };
  await denied(await write(null, input), 401, 'UNAUTHENTICATED');
  await denied(await write(googleMember, input), 403, 'FORBIDDEN');
  for (const invalid of [{ contact: ' ' }, { category: '다른 팀' }, { endsOn: null },
    { startsOn: '2026-12-07' }, { applicationUrl: 'javascript:alert(1)' }, { applicationUrl: 'https:example.test' }]) {
    await denied(await write(leader, { ...input, ...invalid }), 422, 'VALIDATION_ERROR');
  }
  await denied(await write(leader, input, [file, file]), 422, 'INVALID_MEDIA');
  const created = await write(leader, input, [file]);
  assert.equal(created.status, 201, await created.clone().text());
  const { news: own } = await created.json();
  const second = await write(other, { ...input, title: '미디어 장비 교육', category: '미디어',
    applicationUrl: null, startsOn: null, endsOn: null });
  assert.equal(second.status, 201, await second.clone().text());
  const { news: theirs } = await second.json();

  assert.equal((await (await request('/v1/admin/news', leader.cookie)).json()).items[0].id, own.id);
  const list = await (await request('/v1/admin/news', admin.cookie)).json();
  assert.equal(list.teams.length, 11);
  assert.deepEqual(list.items.map(item => item.id), [theirs.id, own.id]);
  const publicPage = await (await request('/v1/news?limit=1')).json();
  assert.deepEqual(publicPage.items.map(item => item.id), [theirs.id]);
  const next = await (await request(`/v1/news?limit=1&cursor=${publicPage.nextCursor}`)).json();
  assert.deepEqual(next.items.map(item => item.id), [own.id]);
  const { news: publicNews } = await (await request(`/v1/news/${own.id}`)).json();
  assert.equal(publicNews.contact, input.contact);
  assert.equal(publicNews.startsAt, '2026-12-02T15:00:00.000Z');
  assert.equal(publicNews.version, undefined);
  assert.equal(publicNews.authorId, undefined);
  const image = await request(publicNews.imagePath);
  assert.equal(image.headers.get('Content-Type'), 'image/png');
  assert.deepEqual(Buffer.from(await image.arrayBuffer()), png);

  const remove = (actor, item) => request(`/v1/admin/news/${item.id}`, actor.cookie, {
    method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ expectedVersion: item.version }),
  });
  await denied(await write(leader, { ...input, expectedVersion: theirs.version }, [], theirs.id), 404, 'NOT_FOUND');
  await denied(await remove(leader, theirs), 404, 'NOT_FOUND');
  const edited = await write(leader, { ...input, title: '예배팀 수정 소식', expectedVersion: own.version }, [], own.id);
  assert.equal(edited.status, 200, await edited.clone().text());
  const editedNews = (await edited.json()).news;
  assert.equal(editedNews.imagePath, own.imagePath);
  assert.equal(editedNews.title, '예배팀 수정 소식');
  await denied(await remove(leader, own), 409, 'NEWS_CHANGED');
  const replaced = await write(leader, { ...input, expectedVersion: editedNews.version }, [file], own.id);
  assert.equal(replaced.status, 200, await replaced.clone().text());
  const replacedNews = (await replaced.json()).news;
  assert.notEqual(replacedNews.imagePath, own.imagePath);
  await denied(await request(own.imagePath), 404, 'NOT_FOUND');
  assert.equal((await request(replacedNews.imagePath)).status, 200);
  assert.equal((await remove(leader, replacedNews)).status, 200);
  await denied(await request(replacedNews.imagePath), 404, 'NOT_FOUND');
  await denied(await request(`/v1/news/${own.id}`), 404, 'NOT_FOUND');
  assert.equal((await remove(admin, theirs)).status, 200);
}));
