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
