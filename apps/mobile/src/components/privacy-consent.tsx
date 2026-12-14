import { useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useAction, useResource } from '@/hooks/use-resource';
import { API_ORIGIN } from '@/services/config';
import { request } from '@/services/transport';
import { useSession } from '@/services/session';
import { ApiError } from '@/services/errors';
import { AppIcon } from '@/components/app-icon';
import { AppText as Text } from '@/components/app-text';
import { palette } from '@/theme/tokens';
import { Button, Card, ErrorState, LoadingState, Notice, Screen } from './ui';

export const openPrivacyPolicy = () => Linking.openURL(`${API_ORIGIN}/privacy`);
export const openDeletionRequest = () => Linking.openURL(`${API_ORIGIN}/account-deletion`);
export const loadPrivacyPolicy = () => request<{ version: string }>('/v1/privacy');

export function ConsentCheckbox({ label, accepted, onChange, disabled = false, all = false }: {
  label: string; accepted: boolean; onChange: (value: boolean) => void; disabled?: boolean; all?: boolean;
}) {
  return <Pressable accessibilityRole="checkbox" accessibilityLabel={all ? label : `${label} 필수`} disabled={disabled}
    accessibilityState={{ checked: accepted, disabled }} onPress={() => onChange(!accepted)}
    style={({ pressed }) => [styles.consent, all && styles.allConsent, accepted && styles.accepted, pressed && styles.pressed]}>
    <View style={[styles.check, all && styles.allCheck, accepted && styles.checked]}>{accepted && <AppIcon name="check" size={all ? 16 : 14} color={palette.white} strokeWidth={2.5} />}</View>
    <Text style={[styles.consentLabel, all && styles.allLabel]}>{label}</Text>
    {!all && <Text style={styles.required}>필수</Text>}
  </Pressable>;
}

/** Signup consent in one tap: "agree to all" plus the two required items, with the full notice one tap away. */
export function SignupConsent({ privacyAccepted, ageConfirmed, onPrivacyChange, onAgeChange, disabled = false }: {
  privacyAccepted: boolean; ageConfirmed: boolean; onPrivacyChange: (value: boolean) => void; onAgeChange: (value: boolean) => void; disabled?: boolean;
}) {
  return <View style={styles.signupConsent}>
    <ConsentCheckbox all label="필수 항목에 모두 동의합니다" accepted={privacyAccepted && ageConfirmed} disabled={disabled}
      onChange={value => { onPrivacyChange(value); onAgeChange(value); }} />
    <PrivacyAcknowledgement collapsible accepted={privacyAccepted} onChange={onPrivacyChange} />
    <ConsentCheckbox label="만 14세 이상입니다" accepted={ageConfirmed} onChange={onAgeChange} disabled={disabled} />
  </View>;
}

export function MemberInformationConsent({ requiredFor, accepted, onChange, disabled }: {
  requiredFor: '회원가입' | '성도 인증'; accepted: boolean; onChange: (value: boolean) => void; disabled: boolean;
}) {
  return <View style={styles.policyCopy}>
    <Text style={styles.disclosure}>성도 여부, 성도 확인을 위해 선택한 또래와 인증 요청·결과를 성도 확인과 성도 대상 안내에 사용하며 탈퇴할 때까지 보관합니다.</Text>
    <Text style={styles.disclosure}>동의하지 않으면 {requiredFor}을 진행할 수 없어요. 로그인 없이 공개 일정은 볼 수 있습니다.</Text>
    <ConsentCheckbox label="민감정보(성도 정보) 수집·이용에 동의합니다" accepted={accepted} onChange={onChange} disabled={disabled} />
  </View>;
}

export function PrivacyAcknowledgement({ accepted, onChange, collapsible = false }: { accepted: boolean; onChange: (value: boolean) => void; collapsible?: boolean }) {
  const action = useAction();
  const [expanded, setExpanded] = useState(!collapsible);
  return <>
    {collapsible && <View style={styles.summary}>
      <Text style={styles.disclosure}>수집 항목: 로그인 계정 식별자, 이름·성별, 카카오 이메일·프로필 사진, Apple 가입 시 연락처 · 이용 목적: 계정 확인 · 보유 기간: 탈퇴할 때까지</Text>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded }} onPress={() => setExpanded(value => !value)} style={({ pressed }) => [styles.more, pressed && styles.pressed]}>
        <Text style={styles.moreText}>{expanded ? '자세한 내용 접기' : '자세한 내용 보기'}</Text>
        <View style={{ transform: [{ rotate: expanded ? '-90deg' : '90deg' }] }}><AppIcon name="chevron-right" size={14} /></View>
      </Pressable>
    </View>}
    {expanded && <><View style={styles.policyCopy}>
      <Text style={styles.disclosure}>카카오는 계정 식별자와 제공된 이름·이메일·프로필 사진을, Apple은 계정 식별자와 제공을 선택한 이름을 계정 확인에 사용합니다.</Text>
      <Text style={styles.disclosure}>가입 시 이름과 성별을 내 정보에 저장합니다. Apple 계정으로 가입하면 연락처도 입력합니다. 성도 정보는 가입 단계에서 별도로 동의받습니다.</Text>
      <Text style={styles.disclosure}>계정과 동의 정보는 탈퇴할 때까지 보관합니다. 동의하지 않아도 공개 소식과 행사를 볼 수 있어요.</Text>
      <Text style={styles.disclosure}>외부 신청 정보는 해당 페이지의 안내를 따릅니다. 오류 진단에 사용하는 정보와 처리 방식은 개인정보 처리방침에서 확인할 수 있어요.</Text>
    </View>
    <Button label="개인정보 처리방침 보기" compact icon="arrow-up-right" variant="ghost" busy={action.busy} onPress={() => void action.run(async () => { await openPrivacyPolicy(); })} />
    {action.error && <Notice danger>{action.error}</Notice>}</>}
    <ConsentCheckbox label="개인정보 수집·이용에 동의합니다" accepted={accepted} onChange={onChange} />
  </>;
}

const styles = StyleSheet.create({
  policyCopy: { gap: 8 },
  disclosure: { color: palette.muted, fontSize: 13, lineHeight: 21 },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 52, padding: 11, borderRadius: 14, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.stone },
  accepted: { borderColor: palette.limeBorder, backgroundColor: palette.sage },
  pressed: { opacity: 0.75 },
  signupConsent: { gap: 10 },
  allConsent: { minHeight: 56, backgroundColor: palette.surface, borderColor: palette.forestDark, borderWidth: 1.5 },
  allCheck: { width: 24, height: 24, borderRadius: 12 },
  allLabel: { fontSize: 15, lineHeight: 22, fontWeight: '800' },
  summary: { gap: 4, paddingHorizontal: 2 },
  more: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 36, alignSelf: 'flex-start' },
  moreText: { color: palette.forest, fontSize: 13, lineHeight: 20, fontWeight: '700' },
  check: { width: 20, height: 20, borderRadius: 6, borderWidth: 1, borderColor: palette.muted, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: palette.forest, borderColor: palette.forest },
  consentLabel: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 20, fontWeight: '700', color: palette.ink },
  required: { fontSize: 11, lineHeight: 18, fontWeight: '700', color: palette.forest },
});

export function PrivacyConsentScreen() {
  const [acceptedVersion, setAcceptedVersion] = useState<string>();
  const [ageConfirmed, setAgeConfirmed] = useState(false);
  const policy = useResource(loadPrivacyPolicy);
  const { refresh, signOut } = useSession();
  const action = useAction();
  const version = policy.data?.version;
  return <Screen back title="개인정보 수집·이용 동의" subtitle="계정 기능을 이용하려면 최신 처리방침을 확인해 주세요.">
    {policy.loading ? <LoadingState /> : policy.error ? <ErrorState message={policy.error} onRetry={() => void policy.reload()} /> : <Card>
      <SignupConsent privacyAccepted={!!version && acceptedVersion === version} ageConfirmed={ageConfirmed} disabled={action.busy}
        onPrivacyChange={value => setAcceptedVersion(value ? version : undefined)} onAgeChange={setAgeConfirmed} />
      <Button label="동의하고 계속하기" busy={action.busy} disabled={!version || acceptedVersion !== version || !ageConfirmed} onPress={() => void action.run(async () => {
        try { await request('/v1/me/privacy-consent', { method: 'POST', body: JSON.stringify({ version, accepted: true, ageConfirmed }) }); }
        catch (error) {
          if (error instanceof ApiError && error.code === 'PRIVACY_VERSION_CHANGED') await policy.reload();
          throw error;
        }
        await refresh();
      })} />
    </Card>}
    {action.error && <Notice danger>{action.error}</Notice>}
    <Button label="공개 행사 둘러보기" variant="ghost" onPress={() => router.replace('/events')} />
    <Button label="계정 삭제" variant="ghost" disabled={action.busy} onPress={() => router.push('/account/delete')} />
    <Button label="로그아웃" variant="ghost" disabled={action.busy} onPress={() => void action.run(async () => { await signOut(); router.replace('/events'); })} />
  </Screen>;
}
