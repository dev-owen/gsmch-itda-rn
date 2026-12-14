import { Buffer } from 'node:buffer';
import { symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto';
import { APIError } from 'better-auth/api';
import type { Bindings } from './types.js';

export function appleConfiguration(env: Bindings) {
  const { APPLE_BUNDLE_ID: bundleId, APPLE_TEAM_ID: teamId, APPLE_KEY_ID: keyId, APPLE_PRIVATE_KEY: privateKey } = env;
  return bundleId && teamId && keyId && privateKey ? { bundleId, teamId, keyId, privateKey } : null;
}

async function appleClientSecret(config: NonNullable<ReturnType<typeof appleConfiguration>>) {
  const pem = config.privateKey.replace(/\\n/g, '\n').replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s+/g, '');
  const bytes = Uint8Array.from(Buffer.from(pem, 'base64'));
  const key = await crypto.subtle.importKey('pkcs8', bytes, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const iat = Math.floor(Date.now() / 1000);
  const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const jwt = `${encode({ alg: 'ES256', kid: config.keyId })}.${encode({ iss: config.teamId,
    sub: config.bundleId, aud: 'https://appleid.apple.com', iat, exp: iat + 300 })}`;
  const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(jwt));
  return `${jwt}.${Buffer.from(signature).toString('base64url')}`;
}

async function appleRequest(path: 'token' | 'revoke', env: Bindings, fields: Record<string, string>) {
  const config = appleConfiguration(env);
  if (!config) throw new Error('Apple sign-in configuration is missing');
  return fetch(`https://appleid.apple.com/auth/${path}`, {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ ...fields, client_id: config.bundleId, client_secret: await appleClientSecret(config) }),
    signal: AbortSignal.timeout(5000),
  });
}

function claims(token: string) {
  try { return JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as { sub?: string; aud?: string; iss?: string }; }
  catch { return null; }
}

function appleEncryptionKey(env: Bindings) {
  if (!env.APPLE_REVOCATION_SECRET || env.APPLE_REVOCATION_SECRET.length < 32 || env.APPLE_REVOCATION_SECRET === env.BETTER_AUTH_SECRET) {
    throw new Error('A separate Apple revocation encryption key is required');
  }
  return env.APPLE_REVOCATION_SECRET;
}

export async function exchangeAppleCode(env: Bindings, identityToken: string, code: string) {
  const encryptionKey = appleEncryptionKey(env);
  const identity = claims(identityToken);
  if (!identity?.sub || identity.aud !== env.APPLE_BUNDLE_ID || identity.iss !== 'https://appleid.apple.com') {
    throw new APIError('UNAUTHORIZED', { code: 'INVALID_APPLE_IDENTITY', message: 'Apple 계정 정보를 확인하지 못했습니다.' });
  }
  let response: Response;
  try { response = await appleRequest('token', env, { grant_type: 'authorization_code', code }); }
  catch { throw new APIError('SERVICE_UNAVAILABLE', { code: 'APPLE_TOKEN_UNAVAILABLE', message: 'Apple 로그인을 잠시 후 다시 시도해 주세요.' }); }
  const body = await response.json<{ id_token?: unknown; refresh_token?: unknown }>().catch(() => null);
  const exchanged = typeof body?.id_token === 'string' ? claims(body.id_token) : null;
  // The token endpoint is Apple's authenticated response. Better Auth also
  // verifies the native token signature, audience, expiration and nonce.
  if (!response.ok || !exchanged || exchanged.sub !== identity.sub || exchanged.aud !== identity.aud
    || exchanged.iss !== identity.iss || typeof body?.refresh_token !== 'string' || !body.refresh_token) {
    throw new APIError('UNAUTHORIZED', { code: 'INVALID_APPLE_CODE', message: 'Apple 인증을 다시 시작해 주세요.' });
  }
  return 'v2:' + await symmetricEncrypt({ key: encryptionKey, data: body.refresh_token });
}

export type RevocableAccount = { providerId: string; accountId: string; appleRevocationToken: string | null };

export async function revokeAccountProviders(env: Bindings, accounts: RevocableAccount[]) {
  let appleManualRevocation = false;
  for (const account of accounts) {
    if (account.providerId === 'apple') {
      if (!account.appleRevocationToken) { appleManualRevocation = true; continue; }
      const stored = account.appleRevocationToken;
      const token = stored.startsWith('v2:')
        ? await symmetricDecrypt({ key: appleEncryptionKey(env), data: stored.slice(3) })
        : await symmetricDecrypt({ key: `itda:apple-revocation:v1:${env.BETTER_AUTH_SECRET}`, data: stored });
      const response = await appleRequest('revoke', env, { token, token_type_hint: 'refresh_token' });
      if (!response.ok) throw new Error('Apple revocation failed');
    }
    if (account.providerId === 'kakao') {
      if (!env.KAKAO_ADMIN_KEY || !/^\d+$/.test(account.accountId)) throw new Error('Kakao unlink configuration is missing');
      const response = await fetch('https://kapi.kakao.com/v1/user/unlink', { method: 'POST',
        headers: { Authorization: `KakaoAK ${env.KAKAO_ADMIN_KEY}`, 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({ target_id_type: 'user_id', target_id: account.accountId }), signal: AbortSignal.timeout(5000) });
      if (!response.ok && (await response.json<{ code?: number }>().catch(() => null))?.code !== -101) throw new Error('Kakao unlink failed');
    }
  }
  return { appleManualRevocation };
}
