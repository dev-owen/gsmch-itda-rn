import { AppText as Text } from '@/components/app-text';
import { useEffect, useState } from 'react';
import { Redirect, useLocalSearchParams, router } from 'expo-router';
import { Platform, StyleSheet, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { AppIcon } from '@/components/app-icon';
import { CommunityArtwork } from '@/components/community-artwork';
import { useSession } from '@/services/session';
import { useAction, useResource } from '@/hooks/use-resource';
import { Body, Button, Card, ErrorState, LoadingState, Notice, Screen } from '@/components/ui';
import { loadPrivacyPolicy, PrivacyAcknowledgement, PrivacyConsentScreen } from '@/components/privacy-consent';
import type { MobileProvider } from '@/domain/types';
import { ApiError } from '@/services/errors';
import { profileCompletionRoute, safeLoginDestination } from '@/services/login-destination';
import { palette } from '@/theme/tokens';

export default function SignInScreen() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const { user, needsKakaoProfile, signIn, authErrorCode } = useSession();
  const action = useAction();
  const policy = useResource(loadPrivacyPolicy);
  const [acceptedVersion, setAcceptedVersion] = useState<string>();
  const [appleAvailable, setAppleAvailable] = useState(false);
  const destination = safeLoginDestination(returnTo);
  const deletionSignIn = destination === '/account/delete';
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let active = true;
    void AppleAuthentication.isAvailableAsync().then(available => { if (active) setAppleAvailable(available); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const version = policy.data?.version;
  const accepted = !!version && acceptedVersion === version;
  const canSignIn = deletionSignIn || accepted && !policy.loading && !policy.error;
  const login = (provider: MobileProvider) => void action.run(async () => {
    if (!canSignIn) return;
    try { await signIn(provider, destination, deletionSignIn ? undefined : version); }
    catch (error) {
      if (error instanceof ApiError && error.code === 'PRIVACY_CONSENT_REQUIRED') await policy.reload();
      throw error;
    }
  });
  if (user || deletionSignIn && authErrorCode === 'PRIVACY_CONSENT_REQUIRED') {
    return <Redirect href={needsKakaoProfile && !deletionSignIn ? profileCompletionRoute(destination) : destination as never} />;
  }
  if (!deletionSignIn && authErrorCode === 'PRIVACY_CONSENT_REQUIRED') return <PrivacyConsentScreen />;
  return <Screen back eyebrow="WELCOME TO ITDA" title={'반가워요,\n함께할 자리가 있어요.'} subtitle="선한목자 젊은이교회 · 우리의 만남을 잇다">
    <CommunityArtwork variant="gathering" style={styles.artwork} />
    <Card><View style={styles.heading}><View style={styles.mark}><AppIcon name="user" size={20} /></View><Text style={styles.cardTitle}>{deletionSignIn ? '삭제할 계정 확인하기' : '나의 계정으로 시작하기'}</Text></View>
      {deletionSignIn ? <Body>잇다에 가입할 때 사용한 로그인 수단을 선택해 주세요.</Body> : policy.loading ? <LoadingState /> : policy.error ? <ErrorState message={policy.error} onRetry={() => void policy.reload()} /> :
        <PrivacyAcknowledgement accepted={accepted} onChange={value => setAcceptedVersion(value ? version : undefined)} />}
      <Button label="카카오로 계속하기" variant="kakao" disabled={!canSignIn} busy={action.busy} onPress={() => login('kakao')} />
      {appleAvailable && <View pointerEvents={canSignIn && !action.busy ? 'auto' : 'none'}
        accessibilityElementsHidden={!canSignIn || action.busy} style={!canSignIn || action.busy ? styles.disabledApple : undefined}>
        <AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE}
          buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK} cornerRadius={12} style={styles.appleButton} onPress={() => login('apple')} />
      </View>}
      {action.error && <Notice danger>{action.error}</Notice>}
    </Card>
    <Button label="먼저 행사 둘러보기" variant="ghost" onPress={() => router.replace('/events')} />
    {!deletionSignIn && <Button label="계정 삭제" variant="ghost" onPress={() => router.push('/account/delete')} />}
  </Screen>;
}
const styles = StyleSheet.create({ artwork: { height: 184, borderRadius: 28 }, heading: { flexDirection: 'row', alignItems: 'center', gap: 11 }, mark: { width: 39, height: 39, borderRadius: 15, backgroundColor: palette.sageLight, alignItems: 'center', justifyContent: 'center' }, cardTitle: { color: palette.forestDark, fontSize: 18, lineHeight: 28, fontWeight: '700', flex: 1 }, appleButton: { width: '100%', height: 52 }, disabledApple: { opacity: 0.42 } });
