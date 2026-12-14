import test from 'node:test';
import assert from 'node:assert/strict';
import { scheduleFields, schedulePatch } from '../src/news-schedule.ts';

test('news schedules display Seoul dates and preserve stored timestamps that were not edited', () => {
  const news = { startsAt: '2027-01-02T15:00:32.000Z', endsAt: '2027-01-02T17:00:15.000Z', allDay: false };
  const fields = scheduleFields(news);
  assert.deepEqual(fields, { start: '2027-01-03T00:00', end: '2027-01-03T02:00', allDay: false });
  assert.deepEqual(schedulePatch(news, fields), {});
  assert.deepEqual(schedulePatch(news, { ...fields, end: '2027-01-03T03:30' }), { endsAt: '2027-01-03T03:30:00+09:00' });
});

test('news schedules use inclusive Seoul dates for all-day events and can be cleared', () => {
  const unscheduled = { startsAt: null, endsAt: null, allDay: false };
  const allDay = { start: '2027-01-03', end: '2027-01-03', allDay: true };
  const schedule = schedulePatch(unscheduled, allDay);
  assert.deepEqual(schedule, { startsAt: '2027-01-03T00:00:00+09:00', endsAt: '2027-01-03T23:59:59.999+09:00', allDay: true });
  assert.deepEqual(scheduleFields(schedule), allDay);
  assert.deepEqual(schedulePatch(schedule, { ...allDay, start: '', end: '' }), { startsAt: null, endsAt: null });
  assert.throws(() => schedulePatch(unscheduled, { ...allDay, start: '' }), /시작 일정/);
});
