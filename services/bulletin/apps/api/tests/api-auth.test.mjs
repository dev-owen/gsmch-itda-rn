import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createHmac, generateKeyPairSync, randomUUID, sign, webcrypto } from 'node:crypto';
import pg from 'pg';
import { app } from '../.test-dist/index.js';
import { registerGoogleAdmin } from '../.test-dist/admin-registration.js';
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
    ADMIN_REGISTRATION_MODE: 'approval', ...envOverrides,
  };
  try {
    await pool.query(await readFile(new URL('../db/schema.sql', import.meta.url), 'utf8'));
    await pool.query(authSchema);
    for (const file of ['event-schema.sql', 'account-schema.sql', 'retreat-schema.sql', 'team-news-schema.sql']) {
      await pool.query(await readFile(new URL(`../db/${file}`, import.meta.url), 'utf8'));
    }
    async function user(id, provider, role = 'user') {
      const token = `token-${id}-${randomUUID()}`;
      await pool.query('INSERT INTO "user" (id,name,email) VALUES ($1,$1,$2)', [id, `${id}@test.invalid`]);
      await pool.query('INSERT INTO "account" (id,"userId","providerId","accountId") VALUES ($1,$2,$3,$2)',
        [`account-${id}`, id, provider || 'kakao']);
      await pool.query('INSERT INTO app_users (user_id,name,role,privacy_policy_version,privacy_consented_at) VALUES ($1,$1,$2,$3,now())', [id, role, PRIVACY_VERSION]);
      if (role === 'admin') await pool.query('INSERT INTO admin_users (user_id) VALUES ($1)', [id]);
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

test('PostgreSQL Kakao signup saves membership choices atomically and queues member verification only for a peer group', { skip: !databaseUrl }, async () => fixture(async ({ pool, user, request }) => {
  const member = await user('signup-member', 'kakao');
  const guest = await user('signup-guest', 'kakao');
  const apple = await user('signup-apple', 'apple');
  const submit = (actor, body) => request('/v1/me/complete-profile', actor?.cookie, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const memberInput = { name: ' 김잇다 ', gender: 'male', peerGroup: '93또래', notChurchMember: false };
  await denied(await submit(null, memberInput), 401, 'UNAUTHENTICATED');
  await denied(await submit(apple, memberInput), 403, 'KAKAO_LOGIN_REQUIRED');
  await denied(await submit(member, { ...memberInput, gender: 'other' }), 422, 'VALIDATION_ERROR');
  await denied(await submit(member, { ...memberInput, peerGroup: '09또래' }), 422, 'VALIDATION_ERROR');
  await denied(await submit(member, { ...memberInput, notChurchMember: true }), 422, 'VALIDATION_ERROR');
  await pool.query("UPDATE app_users SET phone_number='01012345678' WHERE user_id=$1", [member.id]);
  const first = await submit(member, memberInput);
  assert.equal(first.status, 200, await first.clone().text());
  const { user: saved } = await first.json();
  assert.equal(saved.name, '김잇다');
  assert.equal(saved.gender, 'male');
  assert.equal(saved.peerGroup, '93또래');
  assert.equal(saved.signupCompleted, true);
  assert.equal(saved.phoneNumber, '01012345678');
  assert.equal(saved.isMemberVerified, false);
  assert.ok(saved.verificationRequestedAt);
  const retry = await submit(member, { ...memberInput, name: '재시도' });
  assert.deepEqual(await retry.json(), { user: saved });
  assert.deepEqual(await (await request('/v1/me', member.cookie)).json(), { user: saved });
  const second = await submit(guest, { name: ' 방문자 ', gender: 'female', peerGroup: null, notChurchMember: true });
  assert.equal(second.status, 200, await second.clone().text());
  const { user: guestProfile } = await (await request('/v1/me', guest.cookie)).json();
  assert.equal(guestProfile.signupCompleted, true);
  assert.equal(guestProfile.peerGroup, null);
  assert.equal(guestProfile.verificationRequestedAt, null);
}));

test('public privacy and account deletion pages work without a database or app login', async () => {
  const env = { PRIVACY_OPERATOR_NAME: '잇다 <test>', PRIVACY_CONTACT_EMAIL: 'privacy@example.test' };
  const metadata = await app.request('http://localhost/v1/privacy', {}, env);
  assert.equal((await metadata.json()).version, PRIVACY_VERSION);
  const privacy = await app.request('http://localhost/privacy', {}, env);
  assert.equal(privacy.status, 200);
  assert.match(await privacy.text(), /잇다 &lt;test&gt;/);
  const deletion = await app.request('http://localhost/account-deletion', {}, env);
  assert.equal(deletion.status, 200);
  assert.match(await deletion.text(), /mailto:privacy@example\.test/);
});

test('PostgreSQL OAuth starts: Google admin and Kakao app flows preserve state without issuing an unverified session', { skip: !databaseUrl }, async () => fixture(async ({ pool, request, env }) => {
  Object.assign(env, { GOOGLE_CLIENT_ID: 'test-google-client', GOOGLE_CLIENT_SECRET: 'test-google-secret',
    KAKAO_CLIENT_ID: 'test-kakao-client', KAKAO_CLIENT_SECRET: 'test-kakao-secret' });
  for (const [provider, callbackURL, authorizationHost] of [
    ['google', 'http://localhost:5173/admin', 'accounts.google.com'],
    ['kakao', 'itda://auth/callback', 'kauth.kakao.com'],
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
  const accept = (version, accepted = true) => request('/v1/me/privacy-consent', actor.cookie, {
    method: 'POST', headers, body: JSON.stringify({ version, accepted }),
  });
  await denied(await accept('old'), 409, 'PRIVACY_VERSION_CHANGED');
  assert.equal((await accept(PRIVACY_VERSION, false)).status, 422);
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
  async function login(version) {
    const start = await request('/api/auth/sign-in/social', null, { method: 'POST', headers, body: JSON.stringify({
      provider: 'kakao', callbackURL: 'itda://auth/callback', additionalData: { privacyConsentVersion: version },
    }) });
    assert.equal(start.status, 200, await start.clone().text());
    const state = new URL((await start.json()).url).searchParams.get('state');
    const stateCookie = start.headers.getSetCookie().map(cookie => cookie.split(';')[0]).join('; ');
    return request(`/api/auth/callback/kakao?code=test-kakao-code&state=${state}`, stateCookie);
  }
  assert.equal((await login()).status, 302);
  assert.equal((await pool.query('SELECT id FROM "user"')).rowCount, 0);
  const finish = await login(PRIVACY_VERSION);
  assert.equal(finish.status, 302, await finish.clone().text());
  const { token } = (await pool.query('SELECT token FROM "session"')).rows[0];
  const cookie = sessionCookie(token);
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
  const login = (code, version, expectedNonce = nonce) => post('/api/auth/sign-in/social', { provider: 'apple',
    callbackURL: 'itda://auth/callback', idToken: { token, nonce: expectedNonce, accessToken: 'untrusted-token' },
    additionalData: { appleAuthorizationCode: code, privacyConsentVersion: version },
  });
  assert.equal((await login('wrong-subject-code', PRIVACY_VERSION)).status, 401);
  assert.equal((await login('valid-code', PRIVACY_VERSION, randomUUID())).status, 401);
  assert.ok((await login('valid-code')).status >= 400);
  assert.equal((await pool.query('SELECT id FROM "user"')).rowCount, 0);
  const loggedIn = await login('valid-code', PRIVACY_VERSION);
  assert.equal(loggedIn.status, 200, await loggedIn.clone().text());
  const client = await loggedIn.json();
  const cookie = sessionCookie(client.token);
  const account = (await pool.query('SELECT * FROM "account"')).rows[0];
  assert.equal(account.idToken, null);
  assert.equal(account.accessToken, null);
  assert.ok(account.appleRevocationToken && account.appleRevocationToken !== 'private-test-refresh-token');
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
  assert.equal(revoked, 'private-test-refresh-token');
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

test('PostgreSQL API: automatic Google administrator registration and approval-mode transition', { skip: !databaseUrl }, async (t) => fixture(async ({ pool, user, request, env }) => {
  const google = await user('automatic-google', 'google');

  await t.test('the default mode promotes a verified Google session and persists both admin records once', async () => {
    const before = (await pool.query('SELECT version FROM app_users WHERE user_id=$1', [google.id])).rows[0].version;
    const response = await request('/v1/admin/me', google.cookie);
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal((await response.json()).userId, google.id);
    const member = (await pool.query('SELECT role,version FROM app_users WHERE user_id=$1', [google.id])).rows[0];
    assert.deepEqual(member, { role: 'admin', version: before + 1 });
    assert.equal((await pool.query('SELECT user_id FROM admin_users WHERE user_id=$1', [google.id])).rowCount, 1);
    assert.equal((await request('/v1/admin/events', google.cookie)).status, 200);
    assert.equal((await request('/v1/admin/me', google.cookie)).status, 200);
    assert.deepEqual((await pool.query('SELECT role,version FROM app_users WHERE user_id=$1', [google.id])).rows[0], member);
  });

  await t.test('explicit automatic mode initializes and promotes a Google identity without app membership', async () => {
    env.ADMIN_REGISTRATION_MODE = 'automatic';
    const fresh = await user('automatic-new-member', 'google');
    await pool.query('DELETE FROM app_users WHERE user_id=$1', [fresh.id]);
    const response = await request('/v1/admin/me', fresh.cookie);
    assert.equal(response.status, 200, await response.clone().text());
    assert.equal((await pool.query('SELECT role FROM app_users WHERE user_id=$1', [fresh.id])).rows[0].role, 'admin');
    assert.equal((await pool.query('SELECT user_id FROM admin_users WHERE user_id=$1', [fresh.id])).rowCount, 1);
  });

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
  });
}, { ADMIN_REGISTRATION_MODE: undefined }));

test('team news is public and leaders can change only the news they authored', { skip: !databaseUrl }, async () => fixture(async ({ env, pool, user, request }) => {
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
  env.ADMIN_REGISTRATION_MODE = 'automatic';
  assert.equal((await registerGoogleAdmin(pool, leader.id, 1)).role, 'leader');
  assert.deepEqual(await (await request('/v1/admin/access', leader.cookie)).json(), { userId: leader.id, role: 'leader' });
  assert.equal((await pool.query('SELECT 1 FROM admin_users WHERE user_id=$1', [leader.id])).rowCount, 0);
  await denied(await request('/v1/admin/me', leader.cookie), 403, 'FORBIDDEN');
  for (const path of ['/v1/admin/users', '/v1/admin/events', '/v1/admin/bulletins']) {
    await denied(await request(path, leader.cookie), 403, 'FORBIDDEN');
  }
  env.ADMIN_REGISTRATION_MODE = 'approval';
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
