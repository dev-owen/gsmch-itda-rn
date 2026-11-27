import { createAuthClient } from 'better-auth/react';
import { expoClient } from '@better-auth/expo/client';
import * as Linking from 'expo-linking';
import * as AppleAuthentication from 'expo-apple-authentication';
import { randomUUID } from 'expo-crypto';
import { Platform } from 'react-native';
import type { MobileProvider } from '@/domain/types';
import { API_ORIGIN, APP_SCHEME } from './config';
import { logApp } from './diagnostic-log';
import { ApiError } from './errors';
import { removeSecureValue, secureStorage } from './secure-storage';

let pendingReturnTo = '/account';
export function authReturnTo() { return pendingReturnTo; }
let pendingAccountFlow: Promise<unknown> | null = null;
let pendingSignIn: Promise<unknown> | null = null;
let returnClient: AuthClient;
export function authReturnClient() { return returnClient || authClient; }
export async function waitForAuthReturn() { await (pendingAccountFlow || pendingSignIn); }
export function runAccountFlow<T>(work: () => Promise<T>): Promise<T> {
  const task = Promise.resolve().then(work);
  pendingAccountFlow = task;
  void task.finally(() => { if (pendingAccountFlow === task) pendingAccountFlow = null; }).catch(() => {});
  return task;
}
const callback = (proof = false) => Linking.createURL(proof ? '/auth/proof' : '/auth/callback', { scheme: APP_SCHEME });

// Keep the Expo plugin's OAuth callback/cookie handling, while routing sensitive
// linking through the server endpoint that verifies a fresh session.
const protectedAuthFetch: typeof fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url);
  if (url.origin === new URL(API_ORIGIN).origin && url.pathname === '/api/auth/link-social') {
    url.pathname = '/v1/me/login-methods/link';
    return fetch(url, init);
  }
  return fetch(input, init);
};

function client(prefix: string) {
  return createAuthClient({
    baseURL: API_ORIGIN,
    fetchOptions: { credentials: 'include', customFetchImpl: protectedAuthFetch },
    plugins: [expoClient({ scheme: APP_SCHEME, storagePrefix: prefix, storage: secureStorage,
      disableCache: true, webBrowserOptions: { preferEphemeralSession: true } })],
  });
}

export const authClient = client('itda-primary');
export const proofAuthClient = client('itda-proof');
export const reauthClient = client('itda-reauth');
export type AuthClient = typeof authClient;

export async function signInWith(provider: MobileProvider, options: { proof?: boolean; returnTo?: string; client?: AuthClient; privacyConsentVersion?: string } = {}) {
  pendingReturnTo = options.returnTo || '/account';
  const selected = options.client || (options.proof ? proofAuthClient : authClient);
  returnClient = selected;
  logApp('oauth.start', { provider });
  const task = completeSignIn(selected, provider, options.proof, options.privacyConsentVersion);
  pendingSignIn = task;
  try {
    await task;
    logApp(Platform.OS === 'web' ? 'oauth.redirect' : 'oauth.complete', { provider });
  } catch (error) {
    logApp('oauth.incomplete', { provider });
    throw error;
  } finally {
    if (pendingSignIn === task) pendingSignIn = null;
  }
}

async function completeSignIn(selected: AuthClient, provider: MobileProvider, proof?: boolean, privacyConsentVersion?: string) {
  const before = Platform.OS !== 'web' ? (await selected.getSession({ query: { disableCookieCache: true } })).data?.session.id : null;
  const additionalData = { privacyConsentVersion };
  const result = provider === 'apple' ? await signInWithApple(selected, proof, additionalData)
    : await selected.signIn.social({ provider, callbackURL: callback(proof), additionalData });
  if (result.error) throw new ApiError(result.error.code || 'SIGN_IN_FAILED', result.error.message || '로그인을 완료하지 못했습니다.');
  if (Platform.OS !== 'web') {
    const session = await selected.getSession({ query: { disableCookieCache: true } });
    if (!session.data || session.data.session.id === before) throw new ApiError('SIGN_IN_CANCELLED', '로그인이 취소되었거나 완료되지 않았습니다.');
  }
}

async function signInWithApple(selected: AuthClient, proof: boolean | undefined, additionalData: { privacyConsentVersion?: string }) {
  if (Platform.OS !== 'ios' || !await AppleAuthentication.isAvailableAsync()) {
    throw new ApiError('APPLE_SIGN_IN_UNAVAILABLE', 'Apple 로그인은 지원되는 iOS 기기에서 이용할 수 있습니다.');
  }
  const nonce = randomUUID();
  const credential = await AppleAuthentication.signInAsync({ nonce, requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME] }).catch((reason: unknown) => {
    if (typeof reason === 'object' && reason !== null && 'code' in reason && reason.code === 'ERR_REQUEST_CANCELED') {
      throw new ApiError('SIGN_IN_CANCELLED', 'Apple 로그인을 취소했습니다.');
    }
    throw reason;
  });
  if (!credential.identityToken || !credential.authorizationCode) throw new ApiError('APPLE_PROOF_REQUIRED', 'Apple 인증을 다시 시작해 주세요.');
  return selected.signIn.social({ provider: 'apple', callbackURL: callback(proof),
    idToken: { token: credential.identityToken, nonce, user: { name: {
      firstName: credential.fullName?.givenName || undefined, lastName: credential.fullName?.familyName || undefined,
    } } },
    additionalData: { ...additionalData, appleAuthorizationCode: credential.authorizationCode },
  });
}

export function clearNativeAuthSessions() {
  return Promise.all(['itda-primary', 'itda-proof', 'itda-reauth'].flatMap(prefix => [
    removeSecureValue(`${prefix}_cookie`), removeSecureValue(`${prefix}_session_data`),
  ]));
}

export async function signOutOf(clientToClear: AuthClient = authClient) {
  const result = await clientToClear.signOut();
  if (result.error && result.error.status !== 401) throw new ApiError('SIGN_OUT_FAILED', '로그아웃을 완료하지 못했습니다. 다시 시도해 주세요.');
}

export function requireNativeAccountFlow() {
  if (Platform.OS === 'web') throw new ApiError('MOBILE_FLOW_REQUIRED', '로그인 수단 연결과 계정 통합은 모바일 앱에서 진행해 주세요.');
}
