import type { Pool } from 'pg';

export type Bindings = {
  AI?: Ai;
  HYPERDRIVE?: { connectionString: string };
  MEDIA: R2Bucket;
  DATABASE_URL?: string;
  WEB_ORIGIN: string;
  PUBLIC_MEDIA_BASE_URL: string;
  BETTER_AUTH_URL: string;
  BETTER_AUTH_SECRET: string;
  GOOGLE_CLIENT_ID: string;
  GOOGLE_CLIENT_SECRET: string;
  APPLE_REVOCATION_SECRET?: string;
  ANDROID_APP_CERT_SHA256?: string;
  ITDA_REQUEST_LOGS?: string;
  SENTRY_DSN?: string;
  SENTRY_ENVIRONMENT?: string;
  KAKAO_CLIENT_ID?: string;
  KAKAO_CLIENT_SECRET?: string;
  KAKAO_ADMIN_KEY?: string;
  APPLE_BUNDLE_ID?: string;
  APPLE_TEAM_ID?: string;
  APPLE_KEY_ID?: string;
  APPLE_PRIVATE_KEY?: string;
  PRIVACY_CONTACT_EMAIL?: string;
  PRIVACY_OPERATOR_NAME?: string;
  MOBILE_APP_ORIGIN?: string;
  EXTRA_TRUSTED_ORIGINS?: string;
  BULLETIN_SOURCE_ORIGIN?: string;
};

export type AppEnv = { Bindings: Bindings; Variables: { pool: Pool; adminUserId: string; canManageMembers: boolean; requestId?: string } };

export type BulletinRow = {
  id: string;
  service_date: string;
  theme: string;
  cover_media_id: string | null;
  cover_object_key: string | null;
  cover_alt_text: string | null;
  sermon_title: string;
  scripture: string;
  preacher: string;
  status: 'draft' | 'published';
  published_at: string | null;
};
