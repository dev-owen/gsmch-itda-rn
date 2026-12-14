import { Platform } from 'react-native';
import * as Crypto from 'expo-crypto';
import { openAuthSessionAsync } from 'expo-web-browser';
import { API_ORIGIN } from './config';
import { kakaoCallbackStatus } from './login-policy';
import { ApiError } from './errors';
import type { AuthClient } from './auth';

function verifiedLinksAvailable() {
  if (!API_ORIGIN.startsWith('https://')) return false;
  if (Platform.OS !== 'ios') return true;
  const [major, minor] = String(Platform.Version).split('.').map(Number);
  return major > 17 || (major === 17 && minor >= 4);
}

export async function nativeKakao(client: AuthClient, action: 'login' | 'link', proof = false, additionalData = {}) {
  const verifier = Array.from(await Crypto.getRandomBytesAsync(32), value => value.toString(16).padStart(2, '0')).join('');
  const challenge = await Crypto.digestStringAsync(Crypto.CryptoDigestAlgorithm.SHA256, verifier);
  const verified = verifiedLinksAvailable();
  const screen = proof ? 'proof' : 'callback';
  const redirect = verified ? API_ORIGIN + '/auth/' + screen : 'itda://auth/' + screen;
  const completion = new URL('/auth/native-complete', API_ORIGIN);
  completion.search = new URLSearchParams({ challenge, screen, transport: verified ? 'https' : 'scheme', action }).toString();
  const headers = new Headers({ 'Content-Type': 'application/json', 'expo-origin': 'itda://' });
  if (action === 'link') headers.set('Cookie', await client.getCookie());
  const start = await fetch(API_ORIGIN + (action === 'link' ? '/v1/me/login-methods/link' : '/api/auth/sign-in/social'), {
    method: 'POST', credentials: 'omit', headers,
    body: JSON.stringify({ provider: 'kakao', callbackURL: completion.href,
      ...(action === 'login' && { errorCallbackURL: completion.href, additionalData, disableRedirect: true }) }),
  });
  const data = await start.json();
  if (!start.ok || typeof data.url !== 'string') throw new ApiError(data.code || 'SIGN_IN_FAILED', '카카오 인증을 시작하지 못했습니다.');
  const authorization = new URL(data.url);
  if (authorization.origin !== 'https://kauth.kakao.com') throw new ApiError('SIGN_IN_FAILED', '카카오 인증 주소를 확인할 수 없습니다.');
  // The patched proxy transfers only the server-issued OAuth state to the system browser.
  const proxy = new URL('/api/auth/expo-authorization-proxy', API_ORIGIN);
  proxy.searchParams.set('authorizationURL', authorization.href);
  const result = await openAuthSessionAsync(proxy.href, redirect, { preferEphemeralSession: true, preferUniversalLinks: verified });
  if (result.type !== 'success') throw new ApiError('SIGN_IN_CANCELLED', '카카오 로그인이 취소되었습니다.');
  const status = kakaoCallbackStatus(result.url, redirect);
  if (!status) throw new ApiError('INVALID_CALLBACK_URL', '잇다 로그인 복귀 주소를 확인하지 못했습니다.');
  if (status === 'denied') throw new ApiError('SIGN_IN_CANCELLED', '카카오 로그인이 취소되었습니다.');
  if (status === 'email_required') throw new ApiError('KAKAO_EMAIL_REQUIRED', '카카오계정에서 이메일을 인증하고 제공에 동의해 주세요.');
  if (status === 'consent_required') throw new ApiError('PRIVACY_CONSENT_REQUIRED', '개인정보 수집·이용에 동의한 뒤 다시 로그인해 주세요.');
  if (status === 'failed') throw new ApiError('SIGN_IN_FAILED', '카카오 로그인이 완료되지 않았습니다.');
  const returned = new URL(result.url);
  if (action === 'link' && returned.searchParams.get('linked') === '1') return;
  const code = returned.searchParams.get('code');
  if (action !== 'login' || !code) throw new ApiError('SIGN_IN_SESSION_MISSING', '로그인을 다시 시작해 주세요.');
  // The Expo client stores the HTTPS response cookie in this client's own SecureStore namespace.
  const exchange = await client.$fetch('/native-exchange', { method: 'POST', body: { code, verifier } });
  if (exchange.error) throw new ApiError('SIGN_IN_SESSION_MISSING', '로그인이 만료되었습니다. 다시 시작해 주세요.');
  client.$store.notify('$sessionSignal');
}
