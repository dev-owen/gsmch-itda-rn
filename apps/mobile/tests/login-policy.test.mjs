import test from 'node:test';
import assert from 'node:assert/strict';
import { assertMobileLoginProvider, kakaoCallbackStatus, MobileLoginProviderError } from '../src/services/login-policy.ts';

test('mobile account authentication accepts Kakao without invoking rejection', () => {
  assert.doesNotThrow(() => assertMobileLoginProvider('kakao'));
});

test('Android Kakao classifies the matching callback without exposing arbitrary provider messages', () => {
  const callback = 'itda://auth/callback';
  assert.equal(kakaoCallbackStatus(callback, callback), 'returned');
  assert.equal(kakaoCallbackStatus(`${callback}?error=access_denied&error_description=ignored`, callback), 'denied');
  assert.equal(kakaoCallbackStatus(`${callback}?error=email_not_found`, callback), 'email_required');
  assert.equal(kakaoCallbackStatus(`${callback}?error=unexpected`, callback), 'failed');
  assert.equal(kakaoCallbackStatus('itda://auth/proof?error=access_denied', callback), undefined);
  assert.equal(kakaoCallbackStatus('https://auth/callback?error=access_denied', callback), undefined);
});

test('Google and unknown providers fail before any account authentication work can run', () => {
  for (const provider of ['google', 'apple', '', undefined, { provider: 'kakao' }]) {
    let authenticationStarted = false;
    assert.throws(() => {
      assertMobileLoginProvider(provider);
      authenticationStarted = true;
    }, error => error instanceof MobileLoginProviderError
      && error.code === 'PLATFORM_LOGIN_PROVIDER_MISMATCH' && error.status === 403);
    assert.equal(authenticationStarted, false);
  }
});
