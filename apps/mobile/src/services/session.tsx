import { createContext, useCallback, useContext, useEffect, useRef, useState, type PropsWithChildren } from 'react';
import { AppState } from 'react-native';
import { useNetworkState } from 'expo-network';
import type { AppUser, MobileProvider } from '@/domain/types';
import { hasCompletedSignup, signupPhoneNumber } from '@/domain/kakao-profile';
import { authClient, clearNativeAuthSessions, signInWith, signOutOf } from './auth';
import { ApiError } from './errors';
import { request } from './transport';
import { createSessionRefreshGate } from './session-refresh';

type Identity = { user: AppUser; signupProvider: MobileProvider | null };
type Session = { user: AppUser | null; signupProvider: MobileProvider | null; offline: boolean; loading: boolean; error: string | null; authErrorCode: string | null; refresh(): Promise<void>;
  signIn(provider: MobileProvider, returnTo: string, privacyConsentVersion?: string): Promise<void>; signOut(): Promise<void>;
  deletedAccount: { appleManualRevocation?: boolean } | null;
  finishAccountDeletion(result: { appleManualRevocation?: boolean }): Promise<void>; dismissAccountDeletion(): void };
const Context = createContext<Session | null>(null);

async function loadIdentity(): Promise<Identity> {
  const result = await request<{ user: AppUser }>('/v1/me');
  const user: AppUser = { ...result.user, status: result.user.status || 'active' };
  const completed = hasCompletedSignup(user);
  const hasPhone = !!signupPhoneNumber(user.phoneNumber);
  if (completed && hasPhone) return { user, signupProvider: null };
  const session = await request<{ user: { id: string }; provider: string }>('/v1/account/session', { refreshSessionOnError: false });
  if (session.user.id !== user.id) throw new ApiError('SESSION_CHANGED', '로그인 계정이 바뀌었어요. 계정 정보를 다시 불러와 주세요.');
  if (session.provider === 'apple' && (!completed || !hasPhone)) return { user, signupProvider: 'apple' };
  return { user, signupProvider: session.provider === 'kakao' && !completed ? 'kakao' : null };
}

export function SessionProvider({ children }: PropsWithChildren) {
  const network = useNetworkState();
  const offline = network.isConnected === false || network.isInternetReachable === false;
  const wasOffline = useRef(offline);
  const [identity, setIdentity] = useState<Identity | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [authErrorCode, setAuthErrorCode] = useState<string | null>(null);
  const [deletedAccount, setDeletedAccount] = useState<Session['deletedAccount']>(null);
  const [refreshGate] = useState(createSessionRefreshGate);
  const refresh = useCallback(() => refreshGate.run(loadIdentity, {
    success: data => { setIdentity(data); setError(null); setAuthErrorCode(null); },
    failure: reason => { setIdentity(null); setAuthErrorCode(reason instanceof ApiError ? reason.code : null); setError(reason instanceof ApiError && reason.status === 401 ? null : (reason as Error).message); },
    settled: () => setLoading(false),
  }), [refreshGate]);
  useEffect(() => {
    if (wasOffline.current && !offline) void refresh();
    wasOffline.current = offline;
  }, [offline, refresh]);
  useEffect(() => { void Promise.resolve().then(refresh); const subscription = AppState.addEventListener('change', state => { if (state === 'active') void refresh(); }); return () => { subscription.remove(); refreshGate.invalidate(); }; }, [refresh, refreshGate]);
  useEffect(() => { const off = authClient.$store.listen('$sessionSignal', () => { void refresh(); }); return off; }, [refresh]);
  const signIn = useCallback(async (provider: MobileProvider, returnTo: string, privacyConsentVersion?: string) => {
    setDeletedAccount(null);
    const epoch = refreshGate.beginAuthChange();
    try { await signInWith(provider, { returnTo, privacyConsentVersion, appSignIn: true }); }
    catch (reason) { if (refreshGate.finishAuthChange(epoch)) setLoading(false); throw reason; }
    if (refreshGate.finishAuthChange(epoch)) await refresh();
  }, [refresh, refreshGate]);
  const signOut = useCallback(async () => {
    const epoch = refreshGate.beginAuthChange();
    try { await signOutOf(); }
    catch (reason) { if (refreshGate.finishAuthChange(epoch)) setLoading(false); throw reason; }
    if (refreshGate.finishAuthChange(epoch)) { setIdentity(null); setError(null); setAuthErrorCode(null); setLoading(false); }
  }, [refreshGate]);
  const finishAccountDeletion = useCallback(async (result: { appleManualRevocation?: boolean }) => {
    const epoch = refreshGate.beginAuthChange();
    try { await clearNativeAuthSessions(); }
    finally {
      if (refreshGate.finishAuthChange(epoch)) { setIdentity(null); setError(null); setAuthErrorCode(null); setDeletedAccount(result); setLoading(false); }
    }
  }, [refreshGate]);
  return <Context.Provider value={{ user: identity?.user ?? null, signupProvider: identity?.signupProvider ?? null,
    offline, loading, error, authErrorCode, refresh, signIn, signOut, deletedAccount, finishAccountDeletion,
    dismissAccountDeletion: () => setDeletedAccount(null) }}>{children}</Context.Provider>;
}

export function useSession() { const session = useContext(Context); if (!session) throw new Error('SessionProvider가 필요합니다.'); return session; }
