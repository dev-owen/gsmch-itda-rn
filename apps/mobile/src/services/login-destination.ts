const appOrigin = 'https://itda.invalid';

export function safeLoginDestination(value: string | undefined) {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || value.includes('\\')) return '/account';
  try {
    const url = new URL(value, appOrigin);
    if (url.origin !== appOrigin || url.pathname === '/auth' || url.pathname.startsWith('/auth/')) return '/account';
    return url.pathname + url.search + url.hash;
  } catch {
    return '/account';
  }
}

export function profileCompletionRoute(returnTo: string) {
  return { pathname: '/auth/complete-profile' as const, params: { returnTo } };
}
