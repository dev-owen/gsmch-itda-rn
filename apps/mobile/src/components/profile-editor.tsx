import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { AppUser, Gender } from '@/domain/types';
import { api } from '@/services/api';
import { useAction } from '@/hooks/use-resource';
import { Body, Button, Card, DetailRow, Divider, Field, Notice } from './ui';

const genderLabels: Record<Gender, string> = { male: '남성', female: '여성', other: '기타' };

export function ProfileEditor({ user, onSaved }: { user: AppUser; onSaved: () => Promise<void> }) {
  const [cellName, setCellName] = useState(user.cellName || '');
  const [teamName, setTeamName] = useState(user.teamName || '');
  const action = useAction();
  const cellChanged = cellName.trim() !== (user.cellName || '');
  const teamChanged = teamName.trim() !== (user.teamName || '');
  const save = () => void action.run(async () => {
    const result = await api.updateProfile({
      ...(cellChanged && { cellName: cellName.trim() || null }),
      ...(teamChanged && { teamName: teamName.trim() || null }),
    });
    setCellName(result.cellName || '');
    setTeamName(result.teamName || '');
    await onSaved();
    action.setNotice('셀·팀 정보를 저장했습니다.');
  });

  return <Card style={styles.card}>
    <View>
      <DetailRow label="이름" value={user.name || '미입력'} />
      <DetailRow label="또래" value={user.peerGroup || '미입력'} />
      <DetailRow label="성별" value={user.gender ? genderLabels[user.gender] : '미입력'} />
      <DetailRow label="연락처" value={user.phoneNumber || '미입력'} />
    </View>
    <Body muted>기본 정보 변경은 페이지 하단의 관리자 연락처로 요청해 주세요.</Body>
    <Divider />
    <View style={styles.fields}>
      <View style={styles.field}><Field label="셀" value={cellName} onChangeText={setCellName}
        maxLength={80} editable={!action.busy} placeholder="셀 이름" /></View>
      <View style={styles.field}><Field label="팀" value={teamName} onChangeText={setTeamName}
        maxLength={80} editable={!action.busy} placeholder="팀 이름" /></View>
    </View>
    {action.notice && <Notice>{action.notice}</Notice>}
    {action.error && <Notice danger>{action.error}</Notice>}
    <Button label="셀·팀 저장" variant="secondary" compact busy={action.busy} disabled={!cellChanged && !teamChanged} onPress={save} />
  </Card>;
}

const styles = StyleSheet.create({
  card: { padding: 14, gap: 9 },
  fields: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  field: { flexGrow: 1, flexBasis: 116 },
});
