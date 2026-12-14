import * as Sentry from '@sentry/cloudflare';
import type { Bindings } from './types.js';

export function workerSentryEnabled(env: Bindings) {
  return env.ITDA_REQUEST_LOGS === '1' && Boolean(env.SENTRY_DSN);
}

export function instrumentWorker(handler: Required<Pick<ExportedHandler<Bindings>, 'fetch' | 'scheduled'>>) {
  return Sentry.withSentry((env: Bindings) => ({
    dsn: env.SENTRY_DSN,
    environment: env.SENTRY_ENVIRONMENT || 'production',
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      stackFrameVariables: false,
    },
    tracePropagationTargets: [],
    maxBreadcrumbs: 0,
    beforeSendLog: (log) => log.attributes?.source === 'worker' ? log : null,
    beforeSend(event) {
      delete event.request;
      delete event.user;
      delete event.extra;
      delete event.breadcrumbs;
      delete event.transaction;
      delete event.message;
      for (const exception of event.exception?.values ?? []) {
        exception.value = 'Unhandled Worker exception';
      }
      return event;
    },
  }), handler);
}

export function reportWorkerRequest(env: Bindings, fields: {
  requestId: string; route: string; method: string; status: number; durationMs: number;
}) {
  if (!workerSentryEnabled(env) || fields.status < 400) return;
  const method = /^(GET|HEAD|POST|PUT|PATCH|DELETE|OPTIONS)$/.test(fields.method) ? fields.method : 'OTHER';
  const attributes = { ...fields, method, source: 'worker' };
  if (fields.status >= 500) Sentry.logger.error('itda_api_request', attributes);
  else Sentry.logger.warn('itda_api_request', attributes);
}

export function reportWorkerException(error: Error, requestId: string) {
  Sentry.captureException(error, { tags: { requestId, source: 'worker' } });
}

export function reportBulletinSync(status: 'completed' | 'failed') {
  const attributes = { source: 'worker', status };
  if (status === 'failed') Sentry.logger.error('itda_bulletin_sync', attributes);
  else Sentry.logger.info('itda_bulletin_sync', attributes);
}
