import type { EventItem, Registration } from './types';

const badgeDefinitions = [
  { id: 'first-registration', title: '첫 신청', condition: '실제 행사에 처음으로 신청이 확정되면 받을 수 있어요.', target: 1 },
  { id: 'first-attendance', title: '첫 만남', condition: '운영자가 첫 행사 출석을 확인하면 받을 수 있어요.', target: 1 },
  { id: 'three-attendances', title: '다시 만나요', condition: '서로 다른 행사 3개에서 출석이 확인되면 받을 수 있어요.', target: 3 },
  { id: 'five-attendances', title: '함께한 시간', condition: '서로 다른 행사 5개에서 출석이 확인되면 받을 수 있어요.', target: 5 },
] as const;

type BadgeDefinition = typeof badgeDefinitions[number];
export type ActivityBadgeId = BadgeDefinition['id'];
export type ActivityBadge = BadgeDefinition & {
  progress: number;
  earned: boolean;
  earnedAt: string | null;
};

type BadgeRegistration = Pick<Registration, 'id' | 'eventId' | 'status' | 'attendanceStatus' | 'createdAt' | 'confirmedAt' | 'checkedAt'> & {
  event?: Pick<EventItem, 'isDemo' | 'lifecycleStatus'>;
};

function date(value?: string | null) {
  return value && Number.isFinite(Date.parse(value)) ? value : null;
}

function timestamp(value?: string | null) {
  return value ? Date.parse(value) : Number.POSITIVE_INFINITY;
}

export function getActivityBadges(registrations: readonly BadgeRegistration[]) {
  const realRegistrations = registrations.filter(item => item.event && !item.event.isDemo);
  // Reapplying updates confirmedAt. The original registration date still marks the first completed application.
  const applicationDate = (item: BadgeRegistration) => date(item.createdAt) ?? date(item.confirmedAt);
  const firstRegistration = realRegistrations.sort((a, b) => timestamp(applicationDate(a)) - timestamp(applicationDate(b)))[0];

  const attendanceByEvent = new Map<string, string | null>();
  for (const item of realRegistrations) {
    if (item.status !== 'confirmed' || item.attendanceStatus !== 'present' || item.event?.lifecycleStatus === 'cancelled') continue;
    const checkedAt = date(item.checkedAt);
    const previous = attendanceByEvent.get(item.eventId);
    if (previous === undefined || timestamp(checkedAt) < timestamp(previous)) attendanceByEvent.set(item.eventId, checkedAt);
  }
  const attendanceDates = [...attendanceByEvent.values()].sort((a, b) => timestamp(a) - timestamp(b));

  const badges: ActivityBadge[] = badgeDefinitions.map(definition => {
    const { id, target } = definition;
    const isApplication = id === 'first-registration';
    const count = isApplication ? Number(!!firstRegistration) : attendanceDates.length;
    return {
      ...definition,
      progress: Math.min(count, target),
      earned: count >= target,
      earnedAt: isApplication ? (firstRegistration ? applicationDate(firstRegistration) : null) : attendanceDates[target - 1] ?? null,
    };
  });

  const recent = badges.filter(badge => badge.earned).reverse()
    .sort((a, b) => (b.earnedAt ? Date.parse(b.earnedAt) : 0) - (a.earnedAt ? Date.parse(a.earnedAt) : 0));
  return { badges, recent, next: badges.find(badge => !badge.earned), firstRegistrationId: firstRegistration?.id };
}

export function badgeProgressText(badge: ActivityBadge) {
  return `${badge.id === 'first-registration' ? '행사 신청' : '행사 출석'} ${badge.progress} / ${badge.target}회`;
}
