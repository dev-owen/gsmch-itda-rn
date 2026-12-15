import { useState } from 'react';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppIcon } from '@/components/app-icon';
import { AppText as Text } from '@/components/app-text';
import { MemberInformationConsent, PrivacyConsentScreen } from '@/components/privacy-consent';
import { RetreatChoice } from '@/components/retreat-ui';
import { Body, Button, Card, Chip, ErrorState, Field, LoadingState, Notice, Row, Screen } from '@/components/ui';
import { formatSignupPhoneInput, profileGenders, profilePeerGroups, requiredProfileInput, signupPhoneNumber, type SignupGender } from '@/domain/kakao-profile';
import type { AppUser, MobileProvider } from '@/domain/types';
import { useAction } from '@/hooks/use-resource';
import { api } from '@/services/api';
import { safeLoginDestination } from '@/services/login-destination';
import { useSession } from '@/services/session';
import { palette } from '@/theme/tokens';

export default function CompleteProfileScreen() {
  const { returnTo } = useLocalSearchParams<{ returnTo?: string }>();
  const { user, signupProvider, loading, error, authErrorCode, refresh } = useSession();
  const [completed, setCompleted] = useState<AppUser | null>(null);
  const destination = safeLoginDestination(returnTo);
  if (loading) return <Screen title="회원가입"><LoadingState label="계정 정보를 확인하고 있어요" /></Screen>;
  if (authErrorCode === 'PRIVACY_CONSENT_REQUIRED') return <PrivacyConsentScreen />;
  if (error) return <Screen title="회원가입"><ErrorState message={error} onRetry={() => void refresh()} /></Screen>;
  if (!user) return <Redirect href={{ pathname: '/auth/sign-in', params: { returnTo: destination } }} />;
  if (completed?.id === user.id) return <Screen title="회원가입을 축하해요!">
    {completed.peerGroup && <Notice>{completed.isMemberVerified
      ? '성도 인증이 완료되었어요. 내 계정에서 인증 상태를 확인할 수 있어요.'
      : '성도 인증을 요청했어요. 인증이 완료되면 내 계정에서 안내를 확인할 수 있어요.'}</Notice>}
    <Button label="계속하기" busy={!!signupProvider} onPress={() => router.replace(destination as never)} />
  </Screen>;
  if (!signupProvider || destination === '/account/delete') return <Redirect href={destination as never} />;
  return <RequiredProfileForm key={user.id + signupProvider} user={user} provider={signupProvider} onSaved={async saved => {
    if (!user.signupCompleted) setCompleted(saved);
    await refresh();
  }} />;
}

function RequiredProfileForm({ user, provider, onSaved }: { user: AppUser; provider: MobileProvider; onSaved: (user: AppUser) => Promise<void> }) {
  const { signOut } = useSession();
  const [name, setName] = useState(provider === 'apple' || user.gender || user.peerGroup ? user.name : '');
  const [phoneNumber, setPhoneNumber] = useState(signupPhoneNumber(user.phoneNumber) ?? '');
  const [gender, setGender] = useState<SignupGender | ''>(user.gender === 'male' || user.gender === 'female' ? user.gender : '');
  const [peerGroup, setPeerGroup] = useState<string | null>(profilePeerGroups.find(option => option === user.peerGroup) ?? null);
  const [notChurchMember, setNotChurchMember] = useState(false);
  const [showPeerGroups, setShowPeerGroups] = useState(false);
  const [memberInformationConsent, setMemberInformationConsent] = useState(user.memberInformationConsented === true);
  const action = useAction();
  const peerGroupDisabled = notChurchMember || action.busy;
  const needsPhone = !signupPhoneNumber(user.phoneNumber);
  const normalizedPhone = signupPhoneNumber(phoneNumber);
  const canSave = memberInformationConsent && (!needsPhone || !!normalizedPhone)
    && (user.signupCompleted || !!name.trim() && !!gender && (notChurchMember || !!peerGroup));
  const save = () => void action.run(async () => {
    if (!canSave) return;
    const input = user.signupCompleted ? { memberInformationConsent: true as const } : requiredProfileInput({ name, gender, peerGroup, notChurchMember, memberInformationConsent });
    const result = await api.completeProfile({ ...input, ...(needsPhone && normalizedPhone ? { phoneNumber: normalizedPhone } : {}) });
    if (result.id !== user.id) throw new Error('로그인 계정이 바뀌었어요. 다시 로그인해 주세요.');
    await onSaved(result);
  });
  const title = user.signupCompleted ? '가입 정보 확인' : '회원가입';
  const subtitle = user.signupCompleted && !needsPhone ? '기존 가입 정보에 대한 별도 동의를 확인합니다.' : '계정에 사용할 기본 정보를 입력해 주세요.';
  return <Screen title={title} subtitle={subtitle}>
    <Card>
      {!user.signupCompleted && <>
      <Field label="이름" placeholder="참가에 사용할 이름" autoComplete="name"
        value={name} onChangeText={setName} maxLength={50} editable={!action.busy} />
      <Body>성별</Body>
      <View accessibilityRole="radiogroup" accessibilityLabel="성별" style={styles.genders}>
        {profileGenders.map(option => <View key={option.value} style={styles.gender}><RetreatChoice label={option.label} selected={gender === option.value}
          disabled={action.busy} onPress={() => setGender(option.value)} /></View>)}
      </View>
      <View style={styles.field}>
        <Body>또래</Body>
        <Pressable accessibilityRole="button" accessibilityLabel={peerGroup && !notChurchMember ? `또래 선택, ${peerGroup}` : '또래 선택'}
          accessibilityState={{ disabled: peerGroupDisabled, expanded: showPeerGroups }}
          disabled={peerGroupDisabled} onPress={() => setShowPeerGroups(open => !open)}
          style={[styles.control, peerGroupDisabled && styles.disabled]}>
          <Text style={styles.controlText}>{notChurchMember ? '선택하지 않음' : peerGroup ?? '또래를 선택해 주세요'}</Text>
          <View style={showPeerGroups ? styles.chevronUp : styles.chevronDown}><AppIcon name="chevron-right" size={18} /></View>
        </Pressable>
        {showPeerGroups && !peerGroupDisabled && <Row>
          {profilePeerGroups.map(option => <Chip key={option} label={option} selected={option === peerGroup} onPress={() => {
            setPeerGroup(option);
            setShowPeerGroups(false);
          }} />)}
        </Row>}
      </View>
      <Pressable accessibilityRole="checkbox" accessibilityLabel="젊은이교회 성도가 아닙니다."
        accessibilityState={{ checked: notChurchMember, disabled: action.busy }} disabled={action.busy}
        onPress={() => { setNotChurchMember(value => !value); setShowPeerGroups(false); }} style={styles.checkbox}>
        <View style={[styles.box, notChurchMember && styles.checked]}>{notChurchMember && <AppIcon name="check" size={15} color={palette.white} />}</View>
        <Text style={styles.controlText}>젊은이교회 성도가 아닙니다.</Text>
      </Pressable>
      </>}
      {needsPhone && <>
        <Field label="연락처 (필수)" placeholder="010-1234-5678" autoComplete="tel" keyboardType="phone-pad"
          help="010으로 시작하는 휴대전화 번호를 입력해 주세요."
          value={phoneNumber} onChangeText={value => setPhoneNumber(formatSignupPhoneInput(value))} maxLength={40} editable={!action.busy} />
        <Body muted>연락처는 계정과 내 정보 관리에 사용하며 탈퇴할 때까지 보관합니다.</Body>
      </>}
      {!user.memberInformationConsented && <MemberInformationConsent requiredFor="회원가입" accepted={memberInformationConsent} onChange={setMemberInformationConsent} disabled={action.busy} />}
      {action.error && <Notice danger>{action.error}</Notice>}
      <Button label={user.signupCompleted ? needsPhone ? '저장하고 계속하기' : '동의하고 계속하기' : '회원가입 완료'} onPress={save} busy={action.busy} disabled={!canSave} />
    </Card>
    <Button label="나중에 하고 소식 둘러보기" variant="ghost" disabled={action.busy} onPress={() => router.replace('/events')} />
    <View style={styles.links}>
      <Pressable accessibilityRole="button" disabled={action.busy} onPress={() => void action.run(async () => {
        await signOut();
        router.replace('/events');
      })} style={styles.link}><Text style={styles.linkText}>로그아웃</Text></Pressable>
      <Text style={styles.linkDot}>·</Text>
      <Pressable accessibilityRole="button" disabled={action.busy} onPress={() => router.push('/account/delete')} style={styles.link}><Text style={[styles.linkText, styles.dangerLink]}>계정 삭제</Text></Pressable>
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  field: { gap: 8 },
  genders: { flexDirection: 'row', gap: 10 },
  gender: { flex: 1 },
  links: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6 },
  link: { minHeight: 44, paddingHorizontal: 10, justifyContent: 'center' },
  linkText: { color: palette.muted, fontSize: 13, lineHeight: 20, fontWeight: '600', textDecorationLine: 'underline' },
  dangerLink: { color: palette.danger },
  linkDot: { color: palette.muted },
  control: { minHeight: 52, paddingHorizontal: 16, paddingVertical: 12, borderWidth: 1, borderColor: palette.border,
    borderRadius: 16, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  controlText: { color: palette.ink, fontSize: 15, lineHeight: 24, flexShrink: 1 },
  chevronUp: { transform: [{ rotate: '-90deg' }] },
  chevronDown: { transform: [{ rotate: '90deg' }] },
  disabled: { backgroundColor: palette.stone, opacity: 0.6 },
  checkbox: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 },
  box: { width: 24, height: 24, borderRadius: 6, borderWidth: 1, borderColor: palette.muted,
    alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: palette.forest, borderColor: palette.forest },
});
