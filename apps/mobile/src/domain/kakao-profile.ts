import type { AppUser } from './types';

type Profile = Pick<AppUser, 'name' | 'gender' | 'peerGroup' | 'signupCompleted' | 'memberInformationConsented'>;
export const profileGenders = [
  { value: 'male', label: '남자' },
  { value: 'female', label: '여자' },
] as const;
export const profilePeerGroups = [
  ...Array.from({ length: 16 }, (_, index) => `${String(1993 + index).slice(-2)}또래`),
  '사역자', '기타',
];

export type SignupGender = typeof profileGenders[number]['value'];
type SignupConsent = { memberInformationConsent: true; phoneNumber?: string };
type SignupFields = { name: string; gender: SignupGender; peerGroup: string | null; notChurchMember: boolean };
export type SignupProfileInput = SignupConsent | (SignupConsent & SignupFields);

export function signupPhoneNumber(value?: string | null) {
  const normalized = value?.trim().replace(/[\s().-]/g, '') ?? '';
  return /^\+?\d{8,15}$/.test(normalized) ? normalized : null;
}

export function hasCompletedSignup({ name, gender, peerGroup, signupCompleted, memberInformationConsented }: Profile) {
  if (memberInformationConsented !== undefined) return signupCompleted === true && memberInformationConsented;
  // Older API versions use the profile fields as the completion fallback.
  return signupCompleted === true || (!!name.trim() && !!peerGroup?.trim() && !!gender);
}

export function requiredProfileInput({ name, gender, peerGroup, notChurchMember, memberInformationConsent }:
  Omit<SignupFields, 'gender'> & { gender: string; memberInformationConsent: boolean }): SignupConsent & SignupFields {
  const trimmedName = name.trim().normalize('NFC');
  if (!trimmedName || trimmedName.length > 50) throw new Error('이름을 1~50자로 입력해 주세요.');
  if (gender !== 'male' && gender !== 'female') throw new Error('남자 또는 여자를 선택해 주세요.');
  if (!notChurchMember && (!peerGroup || !profilePeerGroups.includes(peerGroup))) throw new Error('목록에서 또래를 선택해 주세요.');
  if (!memberInformationConsent) throw new Error('성도 정보 수집·이용에 별도로 동의해 주세요.');
  return { name: trimmedName, gender, peerGroup: notChurchMember ? null : peerGroup, notChurchMember, memberInformationConsent };
}
