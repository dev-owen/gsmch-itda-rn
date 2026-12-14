import { Platform } from 'react-native';
import { authClient, type AuthClient } from './auth';
import { API_ORIGIN } from './config';
import { logApp } from './diagnostic-log';
import { ApiError, connectionError } from './errors';
import { logAppWarning, responseRequestId } from './sentry';

export async function request<T>(path: string, options: RequestInit & {
  client?: AuthClient; timeoutMs?: number; refreshSessionOnError?: boolean; connectionRecoveryHint?: string;
} = {}): Promise<T> {
  const { client = authClient, timeoutMs = 20_000, refreshSessionOnError = true, connectionRecoveryHint, ...init } = options;
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  if (init.body) headers.set('Content-Type', 'application/json');
  if (Platform.OS !== 'web') {
    const cookie = await client.getCookie();
    if (cookie) headers.set('Cookie', cookie);
  }
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  const route = /^\/v1\/(account|account-merges|admin|bulletins|events|health|me|news|retreats|site-info|sync)(?:[/?]|$)/.exec(path)?.[1] ?? 'other';
  const method = init.method || 'GET';
  let response: Response;
  let payload;
  try {
    response = await fetch(`${API_ORIGIN}${path}`, { ...init, credentials: 'include', headers, signal: controller.signal });
    const body = await response.text();
    try { payload = JSON.parse(body); } catch { payload = null; }
  }
  catch {
    const fields = { route, method, durationMs: Date.now() - startedAt };
    const event = controller.signal.aborted ? 'api.timeout' : 'api.network_error';
    logApp(event, fields);
    logAppWarning(event, fields);
    throw connectionError(controller.signal.aborted, connectionRecoveryHint);
  }
  finally { clearTimeout(timeout); }
  const requestId = responseRequestId(response);
  const fields = { route, method, status: response.status, durationMs: Date.now() - startedAt };
  const sentryFields = requestId ? { ...fields, requestId } : fields;
  logApp('api.response', { ...fields, requestId });
  if (!response.ok) {
    logAppWarning('api.request_failed', sentryFields);
    // Refresh the app identity after a rejected primary session. The identity
    // lookup itself must not notify again, or an expired cookie would loop.
    if (refreshSessionOnError && client === authClient && path !== '/v1/me' && (response.status === 401 || ['APP_LOGIN_REQUIRED', 'KAKAO_LOGIN_REQUIRED', 'PRIVACY_CONSENT_REQUIRED'].includes(payload?.code))) {
      authClient.$store.notify('$sessionSignal');
    }
    throw new ApiError(payload?.code || 'REQUEST_FAILED', payload?.message || '요청을 처리하지 못했습니다. 잠시 후 다시 시도해 주세요.', response.status, requestId);
  }
  if (!payload) {
    logAppWarning('api.invalid_response', sentryFields);
    throw new ApiError('INVALID_RESPONSE', '응답을 확인할 수 없습니다. 다시 시도해 주세요.', response.status, requestId);
  }
  return payload as T;
}
