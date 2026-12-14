import { z } from 'zod';

export const genderInput = z.enum(['male', 'female', 'other']);
export const peerGroupInput = z.string().trim().min(1, '또래를 입력해 주세요.').max(30).transform(value => value.normalize('NFC'));
export const phoneNumberInput = z.string().trim().max(40)
  .transform(value => value.replace(/[\s().-]/g, ''))
  .refine(value => /^\+?\d{8,15}$/.test(value), '연락처를 확인해 주세요.');
const optionalText = (limit: number) => z.string().trim().max(limit).nullable().optional().transform(value => value || null);
export const retreatRegistrationInput = z.object({
  participantName: z.string().trim().min(1, '이름을 입력해 주세요.').max(50).transform(value => value.normalize('NFC')),
  peerGroup: peerGroupInput, gender: genderInput, phoneNumber: phoneNumberInput,
  departureOption: z.enum(['main', 'late', 'car', 'other']), departureNote: optionalText(200),
  prayerRequest: optionalText(2000), expectedEventVersion: z.number().int().positive(),
  expectedRegistrationVersion: z.number().int().min(0),
}).strict().superRefine((input, context) => {
  if (['car', 'other'].includes(input.departureOption) && !input.departureNote) {
    context.addIssue({ code: 'custom', path: ['departureNote'], message: '출발 예정 시각을 입력해 주세요.' });
  }
});
const affiliation = z.string().trim().max(80).refine(value => !/[\p{Cc}\p{Cs}]/u.test(value), '사용할 수 없는 문자가 포함되어 있습니다.')
  .nullable().transform(value => value?.normalize('NFC') || null).optional();
export const profilePatchInput = z.object({
  name: z.string().trim().min(1).max(50).transform(value => value.normalize('NFC')).optional(),
  peerGroup: peerGroupInput.nullable().optional(), gender: genderInput.nullable().optional(),
  phoneNumber: phoneNumberInput.nullable().optional(),
  cellName: affiliation, teamName: affiliation,
}).strict().refine(value => Object.keys(value).length > 0, '변경할 정보를 입력해 주세요.');

const signupPeerGroup = /^(?:(?:9[3-9]|0[0-8])또래|사역자|기타)$/;
export const signupProfileInput = z.object({
  name: z.string().trim().min(1, '이름을 입력해 주세요.').max(50).transform(value => value.normalize('NFC')),
  gender: z.enum(['male', 'female'], { error: '남자 또는 여자를 선택해 주세요.' }),
  notChurchMember: z.boolean(),
  peerGroup: z.string().regex(signupPeerGroup, '목록에서 또래를 선택해 주세요.').nullable(),
  phoneNumber: phoneNumberInput.optional(),
  memberInformationConsent: z.literal(true, { error: '성도 정보 수집·이용에 별도로 동의해 주세요.' }),
}).strict().refine(value => value.notChurchMember === (value.peerGroup === null), {
  path: ['peerGroup'], message: '또래 또는 젊은이교회 성도가 아님을 선택해 주세요.',
});
