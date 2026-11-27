import { useState } from 'react';
import type { AppUser, Gender } from '@/domain/types';
import { api } from '@/services/api';
import { useAction } from '@/hooks/use-resource';
import { Body, Button, Card, DetailRow, Field, Notice } from './ui';

const genderLabels: Record<Gender, string> = { male: '남성', female: '여성', other: '기타' };

export function ProfileEditor({ user, onSaved }: { user: AppUser; onSaved: () => Promise<void> }) {
  const [name, setName] = useState(user.name);
  const [phoneNumber, setPhoneNumber] = useState(user.phoneNumber || '');
  const action = useAction();
  const changed = name !== user.name || phoneNumber !== (user.phoneNumber || '');
  const save = () => void action.run(async () => {
    if (!name.trim()) throw new Error('이름을 입력해 주세요.');
    const phone = phoneNumber.replace(/[\s().-]/g, '');
    if (phone && !/^\+?\d{8,15}$/.test(phone)) throw new Error('연락처를 확인해 주세요.');
    const result = await api.updateProfile({ name: name.trim(), phoneNumber: phone || null });
    setName(result.name); setPhoneNumber(result.phoneNumber || '');
    await onSaved(); action.setNotice('내 정보를 저장했습니다. 이미 접수한 신청서는 자동으로 바뀌지 않습니다.');
  });
  return <Card>
    <Field label="이름" value={name} onChangeText={setName} maxLength={50} editable={!action.busy} autoComplete="name" />
    <DetailRow label="또래" value={user.peerGroup || '미입력'} />
    <DetailRow label="성별" value={user.gender ? genderLabels[user.gender] : '미입력'} />
    <Field label="연락처" value={phoneNumber} onChangeText={setPhoneNumber} editable={!action.busy} keyboardType="phone-pad" autoComplete="tel" maxLength={40} placeholder="010-1234-5678" />
    <Body muted>이름과 연락처를 수정할 수 있어요. 저장된 정보는 수련회 신청서에 미리 입력됩니다.</Body>
    {action.notice && <Notice>{action.notice}</Notice>}{action.error && <Notice danger>{action.error}</Notice>}
    <Button label="내 정보 저장" variant="secondary" busy={action.busy} disabled={!changed || !name.trim()} onPress={save} />
  </Card>;
}
