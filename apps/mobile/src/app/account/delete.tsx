import { useState } from 'react';
import { Linking, Platform } from 'react-native';
import { router } from 'expo-router';
import { api } from '@/services/api';
import { useSession } from '@/services/session';
import { useAction } from '@/hooks/use-resource';
import { openDeletionRequest } from '@/components/privacy-consent';
import { Body, Button, Card, Field, LoadingState, Notice, Screen } from '@/components/ui';

export default function DeleteAccountScreen() {
  const { user, loading, authErrorCode, deletedAccount, finishAccountDeletion, dismissAccountDeletion } = useSession();
  const [word, setWord] = useState('');
  const action = useAction();
  const openWeb = () => void action.run(async () => { await openDeletionRequest(); });
  if (deletedAccount) return <Screen title="계정이 삭제되었습니다">
    {deletedAccount.appleManualRevocation && <Card><Body>Apple 계정 설정에서 잇다에 부여한 로그인 권한을 해제할 수 있습니다.</Body>
      <Button label="Apple 계정 관리 열기" variant="ghost" onPress={() => void action.run(async () => { await Linking.openURL('https://account.apple.com/'); })} /></Card>}
    {action.error && <Notice danger>{action.error}</Notice>}
    <Button label="공개 행사 둘러보기" onPress={() => { dismissAccountDeletion(); router.replace('/events'); }} />
  </Screen>;

  const remove = () => void action.run(async () => {
    if (word.trim() !== '탈퇴') return;
    await finishAccountDeletion(await api.deleteAccount());
  });
  return <Screen back title="계정 삭제">
    <Card><Body>계정과 로그인 연결을 삭제하고 진행 중인 신청을 취소합니다. 지난 신청·출석 상태는 참가자 이름을 제거한 뒤 행사 운영 기록에 남을 수 있습니다.</Body>
      <Body>최근 본인 확인이 없으면 현재 로그인 수단으로 다시 확인합니다. 계정을 삭제하면 복구할 수 없습니다.</Body></Card>
    {loading ? <LoadingState /> : Platform.OS !== 'web' && (user || authErrorCode === 'PRIVACY_CONSENT_REQUIRED') ? <Card>
      <Field label="아래에 ‘탈퇴’를 입력해 주세요" value={word} onChangeText={setWord} editable={!action.busy} />
      <Button label="본인 확인 후 계정 삭제" variant="danger" disabled={word.trim() !== '탈퇴'} busy={action.busy} onPress={remove} />
    </Card> : Platform.OS !== 'web' && <Button label="로그인 화면으로 이동" onPress={() => router.push({ pathname: '/auth/sign-in', params: { returnTo: '/account/delete' } })} />}
    {action.error && <Notice danger>{action.error}</Notice>}
    <Button label="웹에서 계정 삭제 요청하기" variant="ghost" disabled={action.busy} onPress={openWeb} />
  </Screen>;
}
