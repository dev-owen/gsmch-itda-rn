import type { Pool } from 'pg';
import { symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto';
import { z } from 'zod';
import { sha256 } from './account-merge.js';
import type { Bindings } from './types.js';

const digest = z.string().regex(/^[a-f0-9]{64}$/);
const parameters = z.object({
  challenge: digest, screen: z.enum(['callback', 'proof']), transport: z.enum(['https', 'scheme']), action: z.enum(['login', 'link']),
});
const exchangeInput = z.object({ code: z.uuid(), verifier: digest }).strict();
const privateHeaders = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer' };
export const ANDROID_APP_PACKAGE = 'com.gsmchyouth.itda';
const callbackError = /^[a-z0-9_]{1,64}$/i;

export function nativeLoginReturnPage(request: Request, baseURL: string, screen: 'callback' | 'proof') {
  const query = new URL(request.url).searchParams;
  const code = query.get('code');
  const error = query.get('error');
  const validResult = query.size === 1 && (exchangeInput.shape.code.safeParse(code).success ||
    query.get('linked') === '1' || (error !== null && callbackError.test(error)));
  const target = new URL('/auth/' + screen, baseURL);
  const android = /\bAndroid\b/i.test(request.headers.get('User-Agent') || '');
  let content = '<p>이 화면을 닫고 잇다 앱에서 카카오 인증을 다시 시작해 주세요.</p>';
  if (validResult && android && target.protocol === 'https:') {
    // Keep the HTTPS URL expected by the in-flight Expo session and target the installed app.
    target.search = query.toString();
    const intent = `intent://${target.host}${target.pathname}${target.search}#Intent;scheme=https;package=${ANDROID_APP_PACKAGE};end`;
    content = `<p>잇다 앱으로 돌아가 카카오 인증을 마쳐 주세요.</p><a href="${intent}">잇다 앱 열기</a>`;
  }
  return new Response(`<!doctype html>
<html lang="ko"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>카카오 인증 · 잇다</title><style>
body{margin:0;padding:28px;background:#f6f5ed;color:#24362c;font:1rem/1.6 system-ui,sans-serif}
main{max-width:28rem;margin:15vh auto 0}h1{font-size:1.55rem}a{display:inline-block;padding:10px 18px;border-radius:8px;background:#294b38;color:#fff;font-weight:600}
</style></head><body><main><h1>잇다로 돌아가기</h1>${content}</main></body></html>`, {
    headers: { ...privateHeaders, 'Content-Type': 'text/html; charset=utf-8', 'X-Robots-Tag': 'noindex',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; frame-ancestors 'none'" },
  });
}

export function nativeDestination(url: URL, baseURL: string) {
  if (url.origin !== new URL(baseURL).origin || url.pathname !== '/auth/native-complete' || url.username || url.password || url.hash) return null;
  const result = parameters.safeParse(Object.fromEntries(url.searchParams));
  return result.success ? result.data : null;
}

export async function finishNativeLogin(response: Response, path: string, env: Bindings, pool: Pool) {
  const location = response.headers.get('location');
  if (!location) return response;
  const url = new URL(location, env.BETTER_AUTH_URL);
  // A legacy Expo client must update before receiving a native browser session.
  if (!['http:', 'https:'].includes(url.protocol)) return Response.json({ code: 'APP_UPDATE_REQUIRED' }, { status: 400, headers: privateHeaders });
  const destination = nativeDestination(url, env.BETTER_AUTH_URL);
  if (!destination) return response;
  if (path !== '/api/auth/callback/kakao') return Response.json({ code: 'INVALID_CALLBACK_URL' }, { status: 400, headers: privateHeaders });
  const { screen, transport, challenge, action } = destination;
  const target = transport === 'https' ? new URL('/auth/' + screen, env.BETTER_AUTH_URL) : new URL('itda://auth/' + screen);
  const error = url.searchParams.get('error');
  if (error) target.searchParams.set('error', callbackError.test(error) ? error : 'login_failed');
  else {
    const headers = response.headers as Headers & { getAll(name: 'Set-Cookie'): string[] };
    const cookies = headers.getSetCookie?.() ?? headers.getAll('Set-Cookie');
    const cookie = cookies.find(value => /^(?:__Secure-)?better-auth\.session_token=[^;]/.test(value));
    if (action === 'link') target.searchParams.set('linked', '1');
    else if (!cookie) target.searchParams.set('error', 'session_missing');
    else {
      const code = crypto.randomUUID();
      const sealed = await symmetricEncrypt({ key: env.BETTER_AUTH_SECRET, data: cookie });
      await pool.query('DELETE FROM native_login_exchanges WHERE expires_at <= now()');
      await pool.query('INSERT INTO native_login_exchanges (code_hash,challenge,cookie) VALUES ($1,$2,$3)',
        [await sha256(code), challenge, sealed]);
      target.searchParams.set('code', code);
    }
  }
  return new Response(null, { status: 302, headers: { ...privateHeaders, Location: target.href } });
}

export async function exchangeNativeLogin(request: Request, env: Bindings, pool: Pool) {
  const origin = request.headers.get('Origin');
  if (!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json') ||
      (origin && origin !== env.MOBILE_APP_ORIGIN && origin !== 'itda://') || request.headers.get('Sec-Fetch-Site') === 'cross-site') {
    return Response.json({ code: 'UNTRUSTED_EXCHANGE' }, { status: 403, headers: privateHeaders });
  }
  const input = exchangeInput.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ code: 'INVALID_EXCHANGE' }, { status: 400, headers: privateHeaders });
  const { code, verifier } = input.data;
  const result = await pool.query<{ cookie: string }>(
    'DELETE FROM native_login_exchanges WHERE code_hash=$1 AND challenge=$2 AND expires_at>now() RETURNING cookie',
    [await sha256(code), await sha256(verifier)]);
  if (!result.rows.length) return Response.json({ code: 'EXCHANGE_EXPIRED' }, { status: 401, headers: privateHeaders });
  const cookie = await symmetricDecrypt({ key: env.BETTER_AUTH_SECRET, data: result.rows[0].cookie });
  return Response.json({ ok: true }, { headers: { ...privateHeaders, 'Set-Cookie': cookie } });
}
