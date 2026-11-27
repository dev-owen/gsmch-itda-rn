import type { AppUser } from './types';

type Profile = Pick<AppUser, 'name' | 'gender' | 'peerGroup' | 'signupCompleted'>;
export const profileGenders = [
  { value: 'male', label: '남자' },
  { value: 'female', label: '여자' },
] as const;
export const profilePeerGroups = [
  ...Array.from({ length: 16 }, (_, index) => `${String(1993 + index).slice(-2)}또래`),
  '사역자', '기타',
];

export type SignupGender = typeof profileGenders[number]['value'];
export type KakaoSignupInput = { name: string; gender: SignupGender; peerGroup: string | null; notChurchMember: boolean };

export function hasCompletedSignup({ name, gender, peerGroup, signupCompleted }: Profile) {
  // Existing members with a completed profile keep access after the signup step is introduced.
  return signupCompleted === true || (!!name.trim() && !!peerGroup?.trim() && !!gender);
}

export function requiredProfileInput({ name, gender, peerGroup, notChurchMember }:
  Omit<KakaoSignupInput, 'gender'> & { gender: string }): KakaoSignupInput {
  const trimmedName = name.trim().normalize('NFC');
  if (!trimmedName || trimmedName.length > 50) throw new Error('이름을 1~50자로 입력해 주세요.');
  if (gender !== 'male' && gender !== 'female') throw new Error('남자 또는 여자를 선택해 주세요.');
  if (!notChurchMember && (!peerGroup || !profilePeerGroups.includes(peerGroup))) throw new Error('목록에서 또래를 선택해 주세요.');
  return { name: trimmedName, gender, peerGroup: notChurchMember ? null : peerGroup, notChurchMember };
}
