import assert from 'node:assert/strict';
import { test } from 'node:test';
import { badgeProgressText, getActivityBadges } from '../src/domain/activity-badges.ts';

const at = day => `2026-11-${String(day).padStart(2, '0')}T09:00:00.000Z`;
const event = { lifecycleStatus: 'completed', isDemo: false };

function registration(n, overrides = {}) {
  return {
    id: `registration-${n}`,
    eventId: `event-${n}`,
    status: 'confirmed',
    attendanceStatus: 'present',
    createdAt: at(1),
    confirmedAt: at(1),
    checkedAt: at(n + 1),
    event,
    ...overrides,
  };
}

test('an empty profile starts with the first application goal', () => {
  const activity = getActivityBadges([]);
  assert.deepEqual(activity.badges.map(badge => badge.progress), [0, 0, 0, 0]);
  assert.equal(activity.recent.length, 0);
  assert.equal(activity.next?.id, 'first-registration');
  assert.equal(badgeProgressText(activity.next), '행사 신청 0 / 1회');
});

test('the first application survives cancellation and keeps its original date after reapplying', () => {
  const first = registration(1, { status: 'cancelled', attendanceStatus: 'unmarked', confirmedAt: at(6), event: { ...event, lifecycleStatus: 'cancelled' } });
  const later = registration(2, { createdAt: at(3), confirmedAt: at(3), attendanceStatus: 'unmarked' });
  const activity = getActivityBadges([later, first]);
  assert.equal(activity.firstRegistrationId, first.id);
  assert.equal(activity.badges[0].earnedAt, at(1));
  assert.equal(activity.next?.id, 'first-attendance');
  assert.equal(getActivityBadges([{ ...first, status: 'confirmed' }, later]).badges[0].earnedAt, at(1));
});

test('all demo data is excluded and only one confirmed attendance per real event counts', () => {
  const real = registration(1);
  const demo = registration(3, { event: { ...event, isDemo: true } });
  assert.equal(getActivityBadges([demo]).recent.length, 0);
  const activity = getActivityBadges([
    real,
    registration(2, { eventId: real.eventId }),
    demo,
    registration(4, { status: 'cancelled' }),
    registration(5, { event: { ...event, lifecycleStatus: 'cancelled' } }),
    registration(6, { attendanceStatus: 'unmarked' }),
    registration(7, { attendanceStatus: 'absent' }),
    registration(8, { event: undefined }),
  ]);
  assert.deepEqual(activity.badges.map(badge => badge.progress), [1, 1, 1, 1]);
  assert.equal(activity.badges[1].earnedAt, at(2));
  assert.equal(badgeProgressText(activity.next), '행사 출석 1 / 3회');
});

test('threshold dates remain tied to attendance milestones and progress reflects corrections', () => {
  const records = [1, 2, 3, 4, 5, 6].map(n => registration(n)).reverse();
  const completed = getActivityBadges(records);
  assert.equal(completed.next, undefined);
  assert.deepEqual(completed.badges.map(badge => badge.progress), [1, 1, 3, 5]);
  assert.deepEqual(completed.badges.map(badge => badge.earnedAt), [at(1), at(2), at(4), at(6)]);
  assert.deepEqual(completed.recent.slice(0, 2).map(badge => badge.id), ['five-attendances', 'three-attendances']);

  const corrected = getActivityBadges(records.map((item, i) => i < 2 ? { ...item, attendanceStatus: 'absent' } : item));
  assert.equal(corrected.next?.id, 'five-attendances');
  assert.equal(corrected.next?.progress, 4);
  assert.equal(corrected.next?.earnedAt, null);
});

test('legacy rows use confirmation dates and still count when a date is unavailable', () => {
  const activity = getActivityBadges([registration(1, { createdAt: undefined, checkedAt: null })]);
  assert.equal(activity.badges[0].earnedAt, at(1));
  assert.equal(activity.badges[1].earned, true);
  assert.equal(activity.badges[1].earnedAt, null);
});
