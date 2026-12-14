import { useCallback, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { AppText as Text } from '@/components/app-text';
import { ActivityBadgeIcon } from '@/components/activity-badge-icon';
import { getActivityBadges, hasConfirmedAttendance } from '@/domain/activity-badges';
import { useActivityProgress } from '@/services/activity-progress';
import { AppIcon } from '@/components/app-icon';
import { palette } from '@/theme/tokens';
import { router } from 'expo-router';
import { api } from '@/services/api';
import { useSession } from '@/services/session';
import { useAction, useResource } from '@/hooks/use-resource';
import { AccessGate } from '@/components/access-gate';
import { ProfileEditor } from '@/components/profile-editor';
import { FlaticonAttribution } from '@/components/flaticon-attribution';
import { Badge, Body, Button, Card, ListGroup, ListRow, Notice, Row, Screen, Section } from '@/components/ui';
import { MemberInformationConsent, openPrivacyPolicy } from '@/components/privacy-consent';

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
  const [memberInformationConsent, setMemberInformationConsent] = useState(false);
  const [confirm, setConfirm] = useState<'logout' | 'delete' | null>(null);
  const action = useAction();
  const verify = () => void action.run(async () => {
    await api.requestMemberVerification(memberInformationConsent);
    await refresh();
    action.setNotice('성도 인증을 요청했습니다. 관리자가 확인하면 계정에 반영됩니다.');
  });
  const logout = () => void action.run(async () => { await signOut(); router.replace('/events'); });
  const verification = user?.isMemberVerified ? '성도 인증 완료' : user?.verificationRequestedAt ? '성도 인증 확인 중' : '성도 미인증';
  const verified = !!user?.isMemberVerified;
  const pending = !verified && !!user?.verificationRequestedAt;
  return <Screen title="내 계정">
    <View style={styles.content}>
      <Card style={styles.profile}>
        <ProfileAvatar key={user?.profileImageUrl} imageUrl={user?.profileImageUrl} />
        <View style={styles.profileCopy}>
          <Text style={styles.profileName}>{user?.name || '이름 미입력'}</Text>
          <Text style={styles.profileMeta}>{[user?.peerGroup, user?.cellName, user?.teamName].filter(Boolean).join(' · ') || '선한목자 젊은이교회'}</Text>
          <Row style={styles.profileBadges}><Badge label={verification} tone={verified ? 'green' : 'gold'} />{user?.role === 'admin' && <Badge label="관리자" />}</Row>
        </View>
      </Card>

      {!verified && <Card style={[styles.card, styles.verify]}>
        <View style={styles.verifyHeading}><AppIcon name="shield" size={20} /><Text style={styles.verifyTitle}>{pending ? '성도 인증을 확인하고 있어요' : '성도 인증이 필요해요'}</Text></View>
        {pending ? <>
          <Body muted>관리자가 확인하면 계정에 반영됩니다.</Body>
          <Button label="인증 상태 새로 확인" variant="secondary" compact busy={action.busy} onPress={() => void action.run(refresh)} />
        </> : <>
          <Body muted>성도 대상 행사에 참여하려면 인증을 요청해 주세요.</Body>
          {user?.memberInformationConsented === false && <MemberInformationConsent requiredFor="성도 인증"
            accepted={memberInformationConsent} onChange={setMemberInformationConsent} disabled={action.busy} />}
          <Button label="성도 인증 요청" compact busy={action.busy}
            disabled={user?.memberInformationConsented === false && !memberInformationConsent} onPress={verify} />
        </>}
      </Card>}
      {action.notice && <Notice>{action.notice}</Notice>}
      {action.error && <Notice danger>{action.error}</Notice>}

      <AccountBadges userId={user?.id} />

      <Section title="내 정보">
        {user && <ProfileEditor key={user.id} user={user} onSaved={refresh} />}
      </Section>

      <ListGroup title="계정과 도움말">
        <ListRow icon="key" label="로그인 수단 관리" onPress={() => router.push('/account/login-methods')} />
        <ListRow icon="lock" label="개인정보 처리방침" disabled={action.busy} onPress={() => void action.run(openPrivacyPolicy)} trailing={<AppIcon name="arrow-up-right" size={15} color={palette.muted} />} />
        <ListRow icon="phone" label="관리자에게 문의" description="잇다 모험장 오원종 · 010-4178-1136" disabled={action.busy} last
          onPress={() => void action.run(() => Linking.openURL('tel:01041781136'))} />
      </ListGroup>
      <ListGroup>
        <ListRow icon="log-out" label="로그아웃" disabled={action.busy} onPress={() => setConfirm('logout')} />
        <ListRow icon="trash" label="계정 삭제" danger last disabled={action.busy} onPress={() => setConfirm('delete')} />
      </ListGroup>
      <FlaticonAttribution />
    </View>
    <Modal visible={confirm !== null} transparent animationType="fade" onRequestClose={() => setConfirm(null)}>
      <ScrollView contentContainerStyle={styles.backdrop} keyboardShouldPersistTaps="handled">
        <View style={styles.dialog} accessibilityViewIsModal onAccessibilityEscape={() => setConfirm(null)}>
          <Card style={styles.card}>
            <Text accessibilityRole="header" style={styles.dialogTitle}>{confirm === 'logout' ? '로그아웃할까요?' : '계정 삭제를 진행할까요?'}</Text>
            <Body>{confirm === 'logout' ? '다시 로그인하면 내 정보를 볼 수 있어요.' : '계정 삭제는 본인 확인 후 진행되며, 삭제한 계정은 복구할 수 없어요.'}</Body>
            <Row>
              <View style={styles.action}><Button label="취소" variant="secondary" compact onPress={() => setConfirm(null)} /></View>
              <View style={styles.action}><Button label={confirm === 'logout' ? '로그아웃' : '계속'} variant="danger" compact onPress={() => {
                setConfirm(null);
                if (confirm === 'logout') logout();
                if (confirm === 'delete') router.push('/account/delete');
              }} /></View>
            </Row>
          </Card>
        </View>
      </ScrollView>
    </Modal>
  </Screen>;
}

function AccountBadges({ userId }: { userId?: string }) {
  const progress = useActivityProgress();
  const attendance = useResource(useCallback(async () => !!userId && hasConfirmedAttendance(await api.listMyRegistrations()), [userId]));
  const badges = getActivityBadges(progress, attendance.data === true);
  const earned = badges.filter(badge => badge.earned);
  return <Pressable accessibilityRole="button" accessibilityLabel={`내 배지, ${badges.length}개 중 ${earned.length}개 획득`}
    onPress={() => router.push('/activity-badges')} style={({ pressed }) => pressed && styles.pressed}>
    <Card style={[styles.card, styles.badges]}>
      <View style={styles.badgeCopy}>
        <Text style={styles.badgeTitle}>내 배지</Text>
        <Text style={styles.badgeCount}>{badges.length}개 중 {earned.length}개 획득</Text>
        <View style={styles.badgeTrack}><View style={[styles.badgeFill, { width: `${badges.length ? earned.length * 100 / badges.length : 0}%` }]} /></View>
      </View>
      {earned.length > 0 && <View style={styles.badgeIcons} aria-hidden>
        {earned.map(badge => <ActivityBadgeIcon key={badge.id} id={badge.id} size={25} />)}
      </View>}
      <AppIcon name="chevron-right" size={16} />
    </Card>
  </Pressable>;
}

const styles = StyleSheet.create({
  content: { gap: 14 },
  card: { padding: 14, gap: 8 },
  profile: { flexDirection: 'row', alignItems: 'center', gap: 14, padding: 16 },
  profileCopy: { flex: 1, minWidth: 0, gap: 2 },
  profileName: { color: palette.ink, fontSize: 20, lineHeight: 28, fontWeight: '800', letterSpacing: -0.4 },
  profileMeta: { color: palette.muted, fontSize: 13, lineHeight: 20 },
  profileBadges: { marginTop: 4, gap: 6 },
  verify: { backgroundColor: palette.goldLight, borderColor: palette.goldLight, gap: 10 },
  verifyHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  verifyTitle: { color: palette.ink, fontSize: 16, lineHeight: 24, fontWeight: '800' },
  badgeTrack: { height: 6, borderRadius: 3, backgroundColor: palette.stone, overflow: 'hidden', marginTop: 6, maxWidth: 160 },
  badgeFill: { height: '100%', borderRadius: 3, backgroundColor: palette.forest },
  avatar: { width: 60, height: 60, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.sage, overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  action: { flexGrow: 1 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center' },
  badgeCopy: { flexGrow: 1 },
  badgeIcons: { flexDirection: 'row', flexWrap: 'wrap', gap: 2 },
  badgeTitle: { color: palette.ink, fontSize: 16, fontWeight: '700' },
  badgeCount: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  backdrop: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 24, backgroundColor: '#1B241E99' },
  dialog: { width: '100%', maxWidth: 400 },
  dialogTitle: { color: palette.ink, fontSize: 20, lineHeight: 30, fontWeight: '800' },
  pressed: { opacity: 0.72 },
});
