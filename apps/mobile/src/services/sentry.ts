import * as Sentry from '@sentry/react-native';

const dsn = process.env.EXPO_PUBLIC_SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT || (__DEV__ ? 'development' : 'production'),
    sendDefaultPii: false,
    tracePropagationTargets: [],
    enableLogs: true,
    maxBreadcrumbs: 0,
    enableAutoSessionTracking: false,
    beforeSendLog: (log) => log.attributes?.source === 'mobile' ? log : null,
    beforeSend(event) {
      delete event.request;
      delete event.user;
      delete event.extra;
      delete event.breadcrumbs;
      delete event.transaction;
      delete event.message;
      for (const exception of event.exception?.values ?? []) {
        exception.value = 'Unhandled app exception';
      }
      return event;
    },
  });
}

export const wrapApp = dsn ? Sentry.wrap : <T,>(component: T) => component;

export function logAppWarning(event: string, attributes: Record<string, string | number>) {
  if (dsn) Sentry.logger.warn(event, { ...attributes, source: 'mobile' });
}

export function responseRequestId(response: Response): string | null {
  const id = response.headers.get('X-Request-Id');
  return id && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(id) ? id : null;
}
