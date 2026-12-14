import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { compileFunction } from 'node:vm';
import ts from 'typescript';
import { ApiError } from '../src/services/errors.ts';
import { kakaoCallbackStatus } from '../src/services/login-policy.ts';

const api = 'https://api.example.test';
// Load the production service with device and network boundaries supplied by each test.
function loadService(name, imports, fetch) {
  const source = readFileSync(new URL('../src/services/' + name + '.ts', import.meta.url), 'utf8');
  const { outputText } = ts.transpileModule(source, { compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS } });
  const exports = {};
  const require = id => {
    assert.ok(id in imports, 'Missing test adapter for ' + id);
    return imports[id];
  };
  compileFunction(outputText, ['exports', 'require', 'fetch'])(exports, require, fetch);
  return exports;
}

for (const [os, version, transport] of [['android', 36, 'https'], ['ios', '18.7.12', 'scheme'], ['ios', '17.3', 'scheme']]) {
  test(os + ' ' + version + ' Kakao returns to the initiating app and exchanges the code once', async () => {
    let completion;
    const browser = { openAuthSessionAsync: async (proxy, redirect, options) => {
      assert.equal(new URL(proxy).origin, api);
      assert.equal(new URL(new URL(proxy).searchParams.get('authorizationURL')).origin, 'https://kauth.kakao.com');
      assert.equal(options.preferUniversalLinks, transport === 'https');
      assert.equal(redirect, transport === 'https' ? api + '/auth/callback' : 'itda://auth/callback');
      return { type: 'success', url: redirect + '?code=test-exchange' };
    } };
    const client = { $store: { notify() {} }, $fetch: async (path, { method, body }) => {
      assert.equal(path, '/native-exchange');
      assert.equal(method, 'POST');
      assert.equal(body.code, 'test-exchange');
      assert.equal(createHash('sha256').update(body.verifier).digest('hex'), completion.searchParams.get('challenge'));
      assert.equal(completion.href.includes(body.verifier), false);
      return { data: { ok: true } };
    } };
    const { nativeKakao } = loadService('native-kakao', {
      'expo-crypto': { getRandomBytesAsync: async n => randomBytes(n), CryptoDigestAlgorithm: { SHA256: 'sha256' },
        digestStringAsync: async (alg, text) => createHash(alg).update(text).digest('hex') },
      'expo-web-browser': browser, 'react-native': { Platform: { OS: os, Version: version } },
      './config': { API_ORIGIN: api }, './errors': { ApiError }, './login-policy': { kakaoCallbackStatus },
    }, async (url, { body, headers }) => {
      assert.equal(url, api + '/api/auth/sign-in/social');
      assert.equal(headers.has('cookie'), false);
      completion = new URL(JSON.parse(body).callbackURL);
      assert.equal(completion.origin, api);
      assert.equal(completion.pathname, '/auth/native-complete');
      assert.equal(completion.searchParams.get('transport'), transport);
      return Response.json({ url: 'https://kauth.kakao.com/oauth/authorize?state=test-state' });
    });
    await nativeKakao(client, 'login');
    browser.openAuthSessionAsync = async () => ({ type: 'success', url: 'https://other.example.test/auth/callback?code=wrong' });
    await assert.rejects(nativeKakao(client, 'login'), { code: 'INVALID_CALLBACK_URL' });
  });
}

test('native logout revokes all three sessions and preserves unrevoked credentials for retry', async () => {
  const values = new Map();
  const prefixes = ['itda-primary', 'itda-proof', 'itda-reauth'];
  for (const prefix of prefixes) {
    values.set(prefix + '_cookie', prefix);
    values.set(prefix + '_session_data', 'cached');
  }
  const requests = [];
  let offline = true;
  const storage = { setItemAsync: async (key, value) => values.set(key, value) };
  const { signOutOf } = loadService('auth', {
    'better-auth/react': { createAuthClient: ({ plugins: [options] }) => ({ getCookie: async () => values.get(options.storagePrefix + '_cookie') }) },
    '@better-auth/expo/client': { expoClient: opts => opts, storageAdapter: store => store },
    'expo-linking': {}, 'expo-apple-authentication': {}, 'expo-crypto': {}, 'react-native': { Platform: { OS: 'ios' } },
    './config': { API_ORIGIN: api }, './diagnostic-log': {}, './errors': { ApiError },
    './login-destination': {}, './native-kakao': {}, './sentry': {},
    './secure-storage': { secureStorage: storage, removeSecureValue: async key => values.delete(key) },
  }, async (url, options) => {
    assert.equal(url, api + '/api/auth/sign-out');
    assert.equal(options.method, 'POST');
    const prefix = options.headers.Cookie;
    requests.push(prefix);
    return new Response(null, { status: offline && prefix === 'itda-proof' ? 503 : 200 });
  });
  await assert.rejects(signOutOf(), { code: 'SIGN_OUT_FAILED' });
  assert.equal(values.get('itda-proof_cookie'), 'itda-proof');
  assert.equal(values.get('itda-primary_cookie'), 'itda-primary');
  offline = false;
  await signOutOf();
  assert.deepEqual([...new Set(requests)].sort(), [...prefixes].sort());
  assert.equal(values.size, 0);
});

test('the internal store build cannot read or erase installed production credentials', async () => {
  const key = 'itda-primary_cookie';
  const device = new Map([[key, 'production-session']]);
  const bindings = {
    getItem: name => device.get(name) ?? null,
    getItemAsync: async name => device.get(name) ?? null,
    setItem: (name, value) => device.set(name, value),
    setItemAsync: async (name, value) => device.set(name, value),
    deleteItemAsync: async name => device.delete(name),
  };
  const storage = host => loadService('secure-storage', {
    './config': { API_ORIGIN: 'https://' + host + '.gsmch-youth-dev.workers.dev' },
    'react-native': { Platform: { OS: 'ios' } }, 'expo-secure-store': bindings,
  });
  const staging = storage('itda-api-staging');
  const production = storage('itda-api');
  assert.equal(await staging.secureStorage.getItemAsync(key), null);
  staging.secureStorage.setItem(key, 'test-session');
  assert.equal(await staging.secureStorage.getItemAsync(key), 'test-session');
  assert.equal(production.secureStorage.getItem(key), 'production-session');
  await staging.removeSecureValue(key);
  assert.equal(await production.secureStorage.getItemAsync(key), 'production-session');
});
