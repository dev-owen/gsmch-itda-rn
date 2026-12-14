import test from 'node:test';
import assert from 'node:assert/strict';
import worker, { app } from '../.test-dist/index.js';

// A lazy pg Pool is constructed, but anonymous requests must fail before any SQL.
const env = { DATABASE_URL: 'postgres://unused@127.0.0.1:1/unused',
  WEB_ORIGIN: 'https://church.example', BETTER_AUTH_URL: 'https://api.church.example' };
const id = '00000000-0000-4000-8000-000000000001';

test('public images retain immutable cache headers without a database connection', async () => {
  const key = `${id}.webp`;
  const body = new Uint8Array([1, 2, 3]);
  const response = await app.request(`/v1/media/${key}`, undefined, {
    ...env, DATABASE_URL: undefined,
    MEDIA: { get: async objectKey => {
      assert.equal(objectKey, key);
      return { body, httpMetadata: { contentType: 'image/webp' } };
    } },
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('Content-Type'), 'image/webp');
  assert.equal(response.headers.get('Cache-Control'), 'public, max-age=31536000, immutable');
  assert.deepEqual(new Uint8Array(await response.arrayBuffer()), body);
});

test('every mounted admin route and future admin paths reject anonymous requests at the root boundary', async () => {
  const routes = app.routes.filter(route => route.path.startsWith('/v1/admin/') && route.method !== 'ALL');
  assert.ok(routes.length >= 20);
  for (const route of [...routes, { method: 'POST', path: '/v1/admin/future-operation' }]) {
    const path = route.path.replace(/:[^/]+/g, id);
    const response = await app.request(path, { method: route.method }, env);
    assert.equal(response.status, 401, `${route.method} ${path}`);
    assert.equal((await response.json()).code, 'UNAUTHENTICATED');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
  }
});

test('profile, registration, retreat and account identity routes require a session before reading input', async () => {
  for (const [method, path] of [
    ['GET', '/v1/me'], ['PATCH', '/v1/me'], ['POST', '/v1/me/member-verification'],
    ['GET', '/v1/me/registrations'], ['GET', `/v1/me/registrations/${id}`],
    ['PATCH', `/v1/me/registrations/${id}`], ['DELETE', `/v1/me/registrations/${id}`],
    ['GET', '/v1/me/retreats/nehemiah-winter/registration'], ['GET', '/v1/account/session'],
    ['GET', '/v1/me/login-methods'],
  ]) {
    const response = await app.request(path, { method }, env);
    assert.equal(response.status, 401, `${method} ${path}`);
    assert.equal((await response.json()).code, 'UNAUTHENTICATED');
  }
});

test('legacy application endpoints are closed before authentication or input parsing', async () => {
  for (const path of [`/v1/events/${id}/registrations`, '/v1/retreats/nehemiah-winter/registrations']) {
    const response = await app.request(path, { method: 'POST', body: 'invalid JSON' }, env);
    assert.equal(response.status, 410);
    assert.equal((await response.json()).code, 'IN_APP_REGISTRATION_DISABLED');
    assert.equal(response.headers.get('Cache-Control'), 'no-store');
  }
});

test('untrusted browser writes fail before authentication or database work; native writes still require login', async () => {
  for (const headers of [{ Origin: 'https://evil.example' }, { Origin: 'null' }, { 'Sec-Fetch-Site': 'cross-site' }]) {
    const response = await app.request('/v1/admin/bulletins', { method: 'POST', headers }, env);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'UNTRUSTED_ORIGIN');
  }
  for (const headers of [{}, { Origin: env.WEB_ORIGIN }, { Origin: env.BETTER_AUTH_URL }]) {
    const response = await app.request('/v1/admin/bulletins', { method: 'POST', headers }, env);
    assert.equal(response.status, 401);
  }
});

test('raw auth account mutations cannot bypass the account proof routes', async () => {
  for (const path of ['link-social', 'unlink-account', 'delete-user']) {
    const response = await app.request(`/api/auth/${path}/`, { method: 'POST' }, env);
    assert.equal(response.status, 403);
    assert.equal((await response.json()).code, 'ACCOUNT_OPERATION_REQUIRED');
  }
});

test('request logs correlate an auth response without including URL parameters', async (t) => {
  const log = t.mock.method(console, 'info', () => {});
  const response = await app.request('/api/auth/delete-user/?code=private-oauth-code', { method: 'POST' }, { ...env, ITDA_REQUEST_LOGS: '1' });
  assert.equal(response.status, 403);
  const requestId = response.headers.get('X-Request-Id');
  assert.ok(requestId);
  const [message, fields] = log.mock.calls[0].arguments;
  assert.equal(message, 'itda_api_request');
  assert.deepEqual(fields, { requestId, route: 'auth', method: 'POST', status: 403, durationMs: fields.durationMs });
  assert.ok(Number.isFinite(fields.durationMs));
});

test('Worker sends the API error request ID to Sentry without forwarding request data', async (t) => {
  const cloudflareLog = t.mock.method(console, 'info', () => {});
  const envelopes = [];
  t.mock.method(globalThis, 'fetch', async (input, init) => {
    const request = new Request(input, init);
    assert.equal(new URL(request.url).hostname, 'sentry.example');
    envelopes.push(await request.text());
    return Response.json({});
  });
  const tasks = [];
  const ctx = { waitUntil: promise => tasks.push(promise), passThroughOnException() {} };
  const bindings = { ...env, DATABASE_URL: undefined, ITDA_REQUEST_LOGS: '1',
    SENTRY_DSN: 'https://0123456789abcdef@sentry.example/1', SENTRY_ENVIRONMENT: 'test' };
  const response = await worker.fetch(new Request('https://api.church.example/v1/events?code=private-query-value', {
    headers: { Authorization: 'Bearer private-token', Cookie: 'session=private-cookie' },
  }), bindings, ctx);
  for (const task of tasks) await task;

  assert.equal(response.status, 503);
  const requestId = response.headers.get('X-Request-Id');
  assert.ok(requestId);
  assert.equal(cloudflareLog.mock.calls[0].arguments[1].requestId, requestId);
  const contents = envelopes.join('\n');
  assert.match(contents, /"itda_api_request"/);
  assert.ok(contents.includes(requestId));
  assert.doesNotMatch(contents, /private-(query-value|token|cookie)/);
});
