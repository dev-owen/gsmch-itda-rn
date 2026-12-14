import type { ConfigContext } from 'expo/config';

export default function configureApp({ config }: ConfigContext) {
  const api = new URL(process.env.EXPO_PUBLIC_API_URL || 'http://localhost:8787');
  if (process.env.ITDA_APP_VARIANT === 'staging') {
    if (api.href !== 'https://itda-api-staging.gsmch-youth-dev.workers.dev/') {
      throw new Error('검증 빌드에는 잇다 검증 API 주소가 필요합니다.');
    }
    config = { ...config, name: '잇다 검증' };
  }
  if (api.protocol === 'https:') {
    config = { ...config,
      ios: { ...config.ios, associatedDomains: ['applinks:' + api.hostname, 'webcredentials:' + api.hostname] },
      android: { ...config.android, intentFilters: [
        { action: 'VIEW', autoVerify: true, category: ['BROWSABLE', 'DEFAULT'],
          data: ['/auth/callback', '/auth/proof'].map(path => ({ scheme: 'https', host: api.hostname, path })) },
      ] },
    };
  }
  const organization = process.env.SENTRY_ORG;
  const project = process.env.SENTRY_PROJECT;
  if (organization && project && process.env.SENTRY_AUTH_TOKEN) {
    config = {
      ...config,
      plugins: [...(config.plugins ?? []), ['@sentry/react-native/expo', { organization, project }]],
    };
  }

  if (process.env.ITDA_APP_VARIANT !== 'android-alpha') return config;

  return {
    ...config,
    name: '잇다-alpha',
    android: {
      ...config.android,
      icon: config.icon,
      adaptiveIcon: undefined,
    },
  };
}
