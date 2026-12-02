import type { ReactNode } from 'react';
import { Redirect, router } from 'expo-router';
import { StyleSheet, View } from 'react-native';
import { useSession } from '@/services/session';
import { profileCompletionRoute, safeLoginDestination } from '@/services/login-destination';
import { Button, EmptyState, ErrorState, LoadingState, Notice, Screen } from '@/components/ui';
import { useAction } from '@/hooks/use-resource';
import { GreenGradient } from '@/components/green-gradient';
import { WelcomeArtwork } from '@/components/welcome-artwork';
import { FlaticonAttribution } from '@/components/flaticon-attribution';
import { palette } from '@/theme/tokens';
import { PrivacyConsentScreen } from './privacy-consent';

export function AccessGate({ children, admin = false, returnTo }: { children: ReactNode; admin?: boolean; returnTo?: string }) {
  const { user, needsKakaoProfile, loading, error, authErrorCode, refresh, signOut } = useSession();
  const action = useAction();
  if (admin) return <Screen title="웹에서 행사 운영하기" back><EmptyState title="웹 관리자 대시보드를 이용해 주세요" description="행사·회원·신청자 관리는 웹 관리자 대시보드에서 Google 계정으로 로그인해 이용할 수 있습니다." action={<Button label="행사 보러 가기" variant="secondary" onPress={() => router.replace('/events')} />} /></Screen>;
  if (loading) return <Screen><LoadingState /></Screen>;
  if (!user && authErrorCode === 'PRIVACY_CONSENT_REQUIRED') return <PrivacyConsentScreen />;
  if (!user && (authErrorCode === 'APP_LOGIN_REQUIRED' || authErrorCode === 'KAKAO_LOGIN_REQUIRED')) return <Screen title="앱에서 다시 로그인해 주세요"><Button label="로그인 화면으로 이동" onPress={() => router.push({ pathname: '/auth/sign-in', params: { returnTo } })} /><Button label="행사 둘러보기" variant="ghost" onPress={() => router.replace('/events')} /></Screen>;
  if (!user && error) return <Screen title="계정 연결을 확인해 주세요"><ErrorState message={error} onRetry={() => void refresh()} /><Button label="행사 둘러보기" variant="ghost" onPress={() => router.replace('/events')} />{returnTo === '/account' && <FlaticonAttribution />}</Screen>;
  if (!user) {
    const account = returnTo === '/account';
    const registrations = returnTo === '/registrations';
    return <Screen
      back={!account && !registrations}
      title={account ? '내 계정' : registrations ? '내 신청' : '로그인이 필요해요'}
      subtitle={account ? '로그인하고 내 정보와 성도 인증을 관리하세요.' : registrations ? '로그인하면 행사 신청 내역을 확인할 수 있어요.' : '로그인한 뒤 계속할 수 있어요.'}
    >
      <View style={styles.hero}><GreenGradient light /><WelcomeArtwork style={styles.artwork} /></View>
      <Button label="로그인하기" onPress={() => router.push({ pathname: '/auth/sign-in', params: returnTo ? { returnTo } : {} })} />
      <Button label="먼저 소식 둘러보기" variant="ghost" onPress={() => router.push('/events')} />
      {account && <FlaticonAttribution />}
    </Screen>;
  }
  if (user.status !== 'active') return <Screen title={user.status === 'merged' ? '통합된 계정이에요' : '계정을 정리하고 있어요'}><EmptyState title={user.status === 'merged' ? '다시 로그인해 주세요' : '계정 삭제가 진행 중입니다'} description={user.status === 'merged' ? '연결된 로그인 수단으로 다시 로그인하면 통합된 신청 내역을 볼 수 있어요.' : '새로운 신청과 계정 변경은 할 수 없습니다.'} action={<Button label="로그아웃" busy={action.busy} onPress={() => void action.run(async () => { await signOut(); router.replace('/events'); })} />} />{action.error && <Notice danger>{action.error}</Notice>}</Screen>;
  if (needsKakaoProfile) return <Redirect href={profileCompletionRoute(safeLoginDestination(returnTo))} />;
  return children;
}

const styles = StyleSheet.create({
  hero: { backgroundColor: palette.sage, borderRadius: 24, overflow: 'hidden', alignItems: 'center', padding: 14 },
  artwork: { width: 166, height: 166 },
});
