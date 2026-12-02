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

export function PrivacyAcknowledgement({ accepted, onChange }: { accepted: boolean; onChange: (value: boolean) => void }) {
  const action = useAction();
  return <>
    <View style={styles.policyCopy}>
      <Text style={styles.disclosure}>카카오는 계정 식별자와 제공된 이름·이메일·프로필 사진을, Apple은 계정 식별자와 제공을 선택한 이름을 계정 확인에 사용합니다. 행사 신청 시 참가 이름과 신청·출석 상태를 운영에 사용합니다.</Text>
      <Text style={styles.disclosure}>카카오 가입 시 이름과 성별을 내 정보에 저장합니다. 젊은이교회 성도가 선택한 또래는 성도 확인에 사용합니다.</Text>
      <Text style={styles.disclosure}>계정과 동의 정보는 탈퇴할 때까지 보관합니다. 동의하지 않아도 공개 소식과 행사를 볼 수 있어요.</Text>
    </View>
    <Button label="개인정보 처리방침 보기" compact icon="arrow-up-right" variant="ghost" busy={action.busy} onPress={() => void action.run(async () => { await openPrivacyPolicy(); })} />
    {action.error && <Notice danger>{action.error}</Notice>}
    <Pressable accessibilityRole="checkbox" accessibilityLabel="개인정보 수집·이용에 동의합니다. 필수"
      accessibilityState={{ checked: accepted }} onPress={() => onChange(!accepted)}
      style={({ pressed }) => [styles.consent, accepted && styles.accepted, pressed && styles.pressed]}>
      <View style={[styles.check, accepted && styles.checked]}>{accepted && <AppIcon name="check" size={14} color={palette.white} strokeWidth={2.5} />}</View>
      <Text style={styles.consentLabel}>개인정보 수집·이용에 동의합니다</Text>
      <Text style={styles.required}>필수</Text>
    </Pressable>
  </>;
}

const styles = StyleSheet.create({
  policyCopy: { gap: 8 },
  disclosure: { color: palette.muted, fontSize: 13, lineHeight: 21 },
  consent: { flexDirection: 'row', alignItems: 'center', gap: 9, minHeight: 52, padding: 11, borderRadius: 14, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.stone },
  accepted: { borderColor: palette.limeBorder, backgroundColor: palette.sage },
  pressed: { opacity: 0.75 },
  check: { width: 20, height: 20, borderRadius: 6, borderWidth: 1, borderColor: palette.muted, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  checked: { backgroundColor: palette.forest, borderColor: palette.forest },
  consentLabel: { flex: 1, minWidth: 0, fontSize: 13, lineHeight: 20, fontWeight: '700', color: palette.ink },
  required: { fontSize: 11, lineHeight: 18, fontWeight: '700', color: palette.forest },
});

export function PrivacyConsentScreen() {
  const [acceptedVersion, setAcceptedVersion] = useState<string>();
  const policy = useResource(loadPrivacyPolicy);
  const { refresh, signOut } = useSession();
  const action = useAction();
  const version = policy.data?.version;
  return <Screen back title="개인정보 수집·이용 동의" subtitle="계정 기능을 이용하려면 최신 처리방침을 확인해 주세요.">
    {policy.loading ? <LoadingState /> : policy.error ? <ErrorState message={policy.error} onRetry={() => void policy.reload()} /> : <Card>
      <PrivacyAcknowledgement accepted={!!version && acceptedVersion === version} onChange={value => setAcceptedVersion(value ? version : undefined)} />
      <Button label="동의하고 계속하기" busy={action.busy} disabled={!version || acceptedVersion !== version} onPress={() => void action.run(async () => {
        try { await request('/v1/me/privacy-consent', { method: 'POST', body: JSON.stringify({ version, accepted: true }) }); }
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
