export class MobileLoginProviderError extends Error {
  readonly code = 'PLATFORM_LOGIN_PROVIDER_MISMATCH';
  readonly status = 403;

  constructor() {
    super('이 계정 작업에서는 카카오 계정을 선택해 주세요.');
    this.name = 'MobileLoginProviderError';
  }
}

/** Existing account-link and secondary account selection use the Kakao browser flow. */
export function assertMobileLoginProvider(provider: unknown): asserts provider is 'kakao' {
  if (provider !== 'kakao') throw new MobileLoginProviderError();
}

export function kakaoCallbackStatus(url: string, callbackURL: string) {
  try {
    const target = new URL(url);
    if (target.hash) return;
    const error = target.searchParams.get('error');
    target.search = '';
    if (target.href !== new URL(callbackURL).href) return;
    if (!error) return 'returned';
    if (error === 'access_denied') return 'denied';
    if (error === 'email_not_found' || error === 'email_not_verified') return 'email_required';
    if (error === 'PRIVACY_CONSENT_REQUIRED') return 'consent_required';
    return 'failed';
  } catch {
    return;
  }
}
