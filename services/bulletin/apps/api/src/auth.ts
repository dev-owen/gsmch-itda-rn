import { betterAuth } from 'better-auth';
import { addOAuthServerContext, APIError, createAuthMiddleware, getOAuthState } from 'better-auth/api';
import { expo } from '@better-auth/expo';
import type { Pool } from 'pg';
import type { Bindings } from './types';
import { automaticAdminRegistration, registerGoogleAdmin } from './admin-registration.js';
import { assertLoginPolicy, LoginPolicyError } from './login-policy.js';
import { appleConfiguration, exchangeAppleCode } from './provider-credentials.js';
import { PRIVACY_REQUIRED, PRIVACY_VERSION } from './privacy.js';
import { sha256 } from './account-merge.js';

function oauthProvider(context: { path?: string; request?: Request; body?: Record<string, unknown> } | null | undefined) {
  const requestPath = context?.request ? new URL(context.request.url).pathname : '';
  const callback = /\/callback\/(google|kakao|apple)(?:\/|$)/.exec(context?.path || '')?.[1]
    || /\/callback\/(google|kakao|apple)(?:\/|$)/.exec(requestPath)?.[1];
  const direct = context?.path === '/sign-in/social' ? context.body?.provider : undefined;
  return callback || (direct === 'google' || direct === 'kakao' || direct === 'apple' ? direct : '');
}

async function privacyAccepted(additionalData: Record<string, unknown> | undefined, path: string | undefined) {
  const value = path === '/sign-in/social' ? additionalData?.privacyConsentVersion : (await getOAuthState())?.serverContext?.privacyConsentVersion;
  return value === PRIVACY_VERSION;
}

export function createAuth(env: Bindings, pool: Pool) {
  const origins = authOrigins(env);
  const apple = appleConfiguration(env);
  const appleRevocations = new Map<string, string>();
  return betterAuth({
    database: pool,
    secret: env.BETTER_AUTH_SECRET,
    baseURL: env.BETTER_AUTH_URL,
    trustedOrigins: origins,
    plugins: [expo()],
    hooks: { before: createAuthMiddleware(async (context) => {
      if (context.path !== '/sign-in/social' && context.path !== '/link-social') return;
      const body = context.body;
      const appleNative = context.path === '/sign-in/social' && body?.provider === 'apple' && !!body.idToken;
      try {
        assertLoginPolicy({ ...body, appleNative, expoOrigin: context.headers?.get('expo-origin') }, env);
      } catch (error) {
        if (!(error instanceof LoginPolicyError)) throw error;
        throw new APIError(error.status === 400 ? 'BAD_REQUEST' : 'FORBIDDEN', { code: error.code, message: error.message });
      }
      const version = body.additionalData?.privacyConsentVersion;
      if (context.path === '/sign-in/social' && version !== undefined && version !== PRIVACY_VERSION) {
        throw new APIError('BAD_REQUEST', { code: 'PRIVACY_CONSENT_REQUIRED', message: PRIVACY_REQUIRED });
      }
      if (body.provider === 'kakao' && version === PRIVACY_VERSION) await addOAuthServerContext({ privacyConsentVersion: version });
      if (appleNative) {
        const { token, nonce } = body.idToken;
        const code = body.additionalData?.appleAuthorizationCode;
        if (!apple) throw new APIError('SERVICE_UNAVAILABLE', { code: 'APPLE_CONFIGURATION_REQUIRED', message: 'Apple 로그인을 준비하고 있습니다.' });
        if (typeof code !== 'string' || !code || code.length > 2048 || typeof token !== 'string' || token.length > 8192
          || typeof nonce !== 'string' || !/^[A-Za-z0-9-]{32,128}$/.test(nonce)) {
          throw new APIError('BAD_REQUEST', { code: 'APPLE_PROOF_REQUIRED', message: 'Apple 인증을 다시 시작해 주세요.' });
        }
        appleRevocations.set(token, await exchangeAppleCode(env, token, code));
        // Keep only the native identity proof and name. Provider credentials in a client body are never stored.
        body.idToken = { token, nonce, user: { name: body.idToken.user?.name } };
        delete body.additionalData.appleAuthorizationCode;
      }
    }) },
    user: { validateUserInfo: async ({ source }, context) => {
      if (source.method !== 'oauth') return;
      // parseState has already verified OAuth state before this identity gate runs,
      // including account-link callbacks which do not create a new session.
      const state = await getOAuthState();
      try {
        assertLoginPolicy({
          provider: source.oauth?.providerId,
          appleNative: context.path === '/sign-in/social' && appleRevocations.has(context.body?.idToken?.token),
          callbackURL: state?.callbackURL ?? context.body?.callbackURL,
          errorCallbackURL: state ? state.errorURL : context.body?.errorCallbackURL,
          newUserCallbackURL: state ? state.newUserURL : context.body?.newUserCallbackURL,
        }, env);
      } catch (error) {
        if (!(error instanceof LoginPolicyError)) throw error;
        return { error: error.code, errorDescription: error.message };
      }
    } },
    emailAndPassword: { enabled: false },
    account: { additionalFields: { appleRevocationToken: { type: 'string', required: false, input: false, returned: false } }, accountLinking: {
      enabled: true, disableImplicitLinking: true, allowDifferentEmails: true,
      allowUnlinkingAll: false, updateUserInfoOnLink: false,
    } },
    session: {
      cookieCache: { enabled: false },
      additionalFields: {
        authVersion: { type: 'number', defaultValue: 1, input: false },
        authProviderId: { type: 'string', defaultValue: '', input: false },
      },
    },
    databaseHooks: {
      user: { create: { before: async (_user, context) => {
        const provider = oauthProvider(context);
        if ((provider === 'apple' || provider === 'kakao')
          && !await privacyAccepted(context?.body?.additionalData, context?.path)) {
          throw new APIError('FORBIDDEN', { code: 'PRIVACY_CONSENT_REQUIRED', message: PRIVACY_REQUIRED });
        }
      } } },
      account: {
        create: { before: async (data) => {
          const token = data.idToken && appleRevocations.get(data.idToken);
          if (token) return { data: { ...data, idToken: null, appleRevocationToken: token } };
        } },
        update: { before: async (data) => {
          const token = data.idToken && appleRevocations.get(data.idToken);
          if (token) return { data: { ...data, idToken: null, appleRevocationToken: token } };
        } },
      },
      session: { create: { before: async (session, context) => {
      const current = await pool.query<{ auth_version: number; status: string }>(
        'SELECT auth_version, status FROM app_users WHERE user_id = $1', [session.userId]);
      if (current.rows[0] && current.rows[0].status !== 'active') return false;
      // The hook runs after Better Auth has validated the provider response.
      const path = context?.path || '';
      const provider = oauthProvider(context);
      const authVersion = current.rows[0]?.auth_version ?? 1;
      if ((provider === 'apple' || provider === 'kakao') && await privacyAccepted(context?.body?.additionalData, path)) {
        await pool.query(`INSERT INTO app_users (user_id, name, role, privacy_policy_version, privacy_consented_at)
          SELECT id,left(btrim(COALESCE(name,'')),50),
            CASE WHEN EXISTS (SELECT 1 FROM admin_users WHERE user_id=$1) THEN 'admin' ELSE 'user' END,$2,now() FROM "user" WHERE id=$1
          ON CONFLICT (user_id) DO UPDATE SET privacy_policy_version=EXCLUDED.privacy_policy_version, privacy_consented_at=now()
          WHERE app_users.status='active' AND app_users.auth_version=$3 AND app_users.privacy_policy_version IS DISTINCT FROM $2`,
        [session.userId, PRIVACY_VERSION, authVersion]);
      }
      if (provider === 'google' && automaticAdminRegistration(env)
        && !await registerGoogleAdmin(pool, session.userId, authVersion)) return false;
      return { data: { ...session, authVersion, authProviderId: provider } };
    } } } },
    socialProviders: {
      ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET ? {
        google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET },
      } : {}),
      ...(env.KAKAO_CLIENT_ID && env.KAKAO_CLIENT_SECRET ? {
        kakao: { clientId: env.KAKAO_CLIENT_ID, clientSecret: env.KAKAO_CLIENT_SECRET },
      } : {}),
      ...(apple ? { apple: { clientId: apple.bundleId, appBundleIdentifier: apple.bundleId,
        mapProfileToUser: async (profile) => ({ email: `apple-${await sha256(profile.sub)}@apple.itda.invalid`, emailVerified: false }),
      } } : {}),
    },
  });
}

export function authOrigins(env: Bindings): string[] {
  return [...new Set([env.WEB_ORIGIN, env.MOBILE_APP_ORIGIN || 'itda://',
    ...(env.EXTRA_TRUSTED_ORIGINS || '').split(',').map((value) => value.trim()),
  ].filter(Boolean))];
}
