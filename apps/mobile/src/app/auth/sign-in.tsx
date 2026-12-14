import { AppText as Text } from '@/components/app-text';
import { useEffect, useState } from 'react';
import { Redirect, useLocalSearchParams, router } from 'expo-router';
import { Platform, StyleSheet, View } from 'react-native';
import * as AppleAuthentication from 'expo-apple-authentication';
import { GreenGradient } from '@/components/green-gradient';
import { WelcomeArtwork } from '@/components/welcome-artwork';
import { useSession } from '@/services/session';
import { useAction, useResource } from '@/hooks/use-resource';
import { Body, Button, Card, ErrorState, LoadingState, Notice, Screen } from '@/components/ui';
import { loadPrivacyPolicy, PrivacyConsentScreen, SignupConsent } from '@/components/privacy-consent';
import type { MobileProvider } from '@/domain/types';
import { ApiError } from '@/services/errors';
import { postLoginDestination, profileCompletionRoute, safeLoginDestination } from '@/services/login-destination';
import { palette } from '@/theme/tokens';

export default function SignInScreen() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const { user, signupProvider, signIn, authErrorCode } = useSession();
  const action = useAction();
  const policy = useResource(loadPrivacyPolicy);
  const [acceptedVersion, setAcceptedVersion] = useState<string>();
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const [appleAvailable, setAppleAvailable] = useState(false);
  const [loginProvider, setLoginProvider] = useState<MobileProvider>();
  const requestedDestination = safeLoginDestination(returnTo);
  const deletionSignIn = requestedDestination === '/account/delete';
  useEffect(() => {
    if (Platform.OS !== 'ios') return;
    let active = true;
    void AppleAuthentication.isAvailableAsync().then(available => { if (active) setAppleAvailable(available); }).catch(() => {});
    return () => { active = false; };
  }, []);
  const version = policy.data?.version;
  const accepted = !!version && acceptedVersion === version;
  const canSignIn = deletionSignIn || accepted && ageConfirmed && !policy.loading && !policy.error;
  const login = (provider: MobileProvider) => void action.run(async () => {
    if (!canSignIn) return;
    setLoginProvider(provider);
    try { await signIn(provider, requestedDestination, deletionSignIn ? undefined : version); }
    catch (error) {
      setLoginProvider(undefined);
      if (error instanceof ApiError && error.code === 'PRIVACY_CONSENT_REQUIRED') await policy.reload();
      throw error;
    }
  });
  if (user || deletionSignIn && authErrorCode === 'PRIVACY_CONSENT_REQUIRED') {
    const destination = postLoginDestination(requestedDestination, loginProvider);
    return <Redirect href={signupProvider && !deletionSignIn ? profileCompletionRoute(destination) : destination as never} />;
  }
  if (!deletionSignIn && authErrorCode === 'PRIVACY_CONSENT_REQUIRED') return <PrivacyConsentScreen />;
  return <Screen back>
    <View style={styles.welcome}>
      <GreenGradient light />
      <WelcomeArtwork style={styles.artwork} />
      <View style={styles.welcomeCopy}>
        <Text accessibilityRole="header" style={styles.title}>{deletionSignIn ? '삭제할 계정 확인하기' : '잇다에 오신 걸 환영해요'}</Text>
        {!deletionSignIn && <Text style={styles.subtitle}>공개 행사의 신청 안내 링크는 로그인 없이 열 수 있어요.</Text>}
      </View>
    </View>
    <Card>
      {!deletionSignIn && <Text accessibilityRole="header" style={styles.cardTitle}>개인정보 수집·이용 동의</Text>}
      {deletionSignIn ? <Body>잇다에 가입할 때 사용한 로그인 수단을 선택해 주세요.</Body> : policy.loading ? <LoadingState /> : policy.error ? <ErrorState message={policy.error} onRetry={() => void policy.reload()} /> :
        <SignupConsent privacyAccepted={accepted} ageConfirmed={ageConfirmed} disabled={action.busy}
          onPrivacyChange={value => setAcceptedVersion(value ? version : undefined)} onAgeChange={setAgeConfirmed} />}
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
const styles = StyleSheet.create({
  welcome: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, backgroundColor: palette.sage, borderRadius: 22, overflow: 'hidden' },
  welcomeCopy: { flex: 1, minWidth: 0, gap: 2 },
  artwork: { width: 84, height: 84 },
  title: { color: palette.forestDark, fontSize: 21, lineHeight: 28, letterSpacing: -0.6, fontWeight: '800' },
  subtitle: { color: palette.forest, fontSize: 13, lineHeight: 20 },
  cardTitle: { color: palette.ink, fontSize: 18, lineHeight: 26, fontWeight: '800' },
  appleButton: { width: '100%', height: 52 },
  disabledApple: { opacity: 0.42 },
});
