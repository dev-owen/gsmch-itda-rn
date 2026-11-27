import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { AppIcon } from '@/components/app-icon';
import { palette } from '@/theme/tokens';
import { router } from 'expo-router';
import { api } from '@/services/api';
import { useSession } from '@/services/session';
import { useAction } from '@/hooks/use-resource';
import { AccessGate } from '@/components/access-gate';
import { ProfileEditor } from '@/components/profile-editor';
import { FlaticonAttribution } from '@/components/flaticon-attribution';
import { Badge, Body, Button, Card, Divider, Notice, Row, Screen, Section } from '@/components/ui';
import { openPrivacyPolicy } from '@/components/privacy-consent';

export default function AccountScreen() { const { user } = useSession(); return <AccessGate returnTo="/account"><AccountDetails key={user?.id} /></AccessGate>; }

function ProfileAvatar({ imageUrl }: { imageUrl?: string | null }) {
  const [failed, setFailed] = useState(false);
  return <View style={styles.avatar}>
    {imageUrl && !failed
      ? <Image source={imageUrl} style={styles.avatarImage} contentFit="cover" accessibilityLabel="카카오 프로필 사진" onError={() => setFailed(true)} />
      : <AppIcon name="user" size={26} />}
  </View>;
}

function AccountDetails() {
  const { user, refresh, signOut } = useSession();
  const action = useAction();
  const verify = () => void action.run(async () => { await api.requestMemberVerification(); await refresh(); action.setNotice('성도 인증을 요청했습니다. 관리자가 확인하면 계정에 반영됩니다.'); });
  const logout = () => void action.run(async () => { await signOut(); router.replace('/events'); });
  return <Screen eyebrow="MY ACCOUNT" title={`${user?.name || '반가운'}님`} subtitle="함께할 이름과 계정을 관리해요." right={<ProfileAvatar key={user?.profileImageUrl} imageUrl={user?.profileImageUrl} />}>
    <Row><Badge label={user?.isMemberVerified ? '성도 인증 완료' : user?.verificationRequestedAt ? '성도 인증 확인 중' : '성도 미인증'} tone={user?.isMemberVerified ? 'green' : 'gold'} />{user?.role === 'admin' && <Badge label="관리자" />}</Row>
    <Section title="내 정보">{user && <ProfileEditor key={`${user.id}:${user.name}:${user.phoneNumber}`} user={user} onSaved={refresh} />}</Section>
    <Section title="성도 인증"><Card><Body>{user?.isMemberVerified ? '성도 인증이 완료되었어요. 성도 대상 행사도 신청할 수 있습니다.' : user?.verificationRequestedAt ? '관리자가 요청을 확인하고 있어요. 아래에서 상태를 새로 확인할 수 있습니다.' : '성도 대상 행사에 참여하려면 인증을 요청해 주세요. 일반 공개 행사에는 인증 없이도 신청할 수 있어요.'}</Body>{!user?.isMemberVerified && !user?.verificationRequestedAt && <Button label="성도 인증 요청" variant="secondary" busy={action.busy} onPress={verify} />}<Button label="인증 상태 새로 확인" variant="ghost" busy={action.busy} onPress={() => void action.run(async () => { await refresh(); })} /></Card></Section>
    <Section title="로그인과 계정"><Card><Button label="로그인 수단 관리" variant="ghost" onPress={() => router.push('/account/login-methods')} /></Card></Section>
    {user?.role === 'admin' && <Section title="교회 행사 운영"><Card><Body muted>행사와 회원 관리는 웹 관리자 대시보드에서 승인된 Google 계정으로 로그인해 주세요.</Body></Card></Section>}
    {action.notice && <Notice>{action.notice}</Notice>}{action.error && <Notice danger>{action.error}</Notice>}
    <Section title="서비스 안내"><Body muted>선한목자 젊은이교회의 행사 정보를 모아 제공하는 개인 프로젝트입니다.</Body><Button label="개인정보 처리방침" variant="ghost" onPress={() => void action.run(async () => { await openPrivacyPolicy(); })} /><FlaticonAttribution /></Section>
    <Button label="로그아웃" variant="ghost" busy={action.busy} onPress={logout} /><Divider />
    <Button label="계정 삭제" variant="ghost" onPress={() => router.push('/account/delete')} />
  </Screen>;
}

const styles = StyleSheet.create({
  avatar: { width: 58, height: 58, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.sage, overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
});
