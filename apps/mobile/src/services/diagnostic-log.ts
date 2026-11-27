export function logApp(event: string, fields: Record<string, string | number | null>) {
  if (__DEV__ || process.env.EXPO_PUBLIC_ENABLE_APP_LOGS === '1') {
    console.info(`[잇다] ${event}`, fields);
  }
}
