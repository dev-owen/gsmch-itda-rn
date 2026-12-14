import test from 'node:test';
import assert from 'node:assert/strict';
import { eventCalendarMonth, filterEvents, isPastEvent, listEventHashtags, shiftSeoulMonth, upcomingEvents, weekRangeLabel } from '../src/domain/event-discovery.ts';

const now = Date.parse('2026-11-13T12:00:00+09:00');
const filters = { period: 'week', hashtag: null, query: '' };
function event(id, fields = {}) {
  return { id, title: id, category: 'event', description: '', location: '', target: '', startsAt: null, endsAt: null,
    allDay: false, lifecycleStatus: 'active', ...fields };
}
const ids = events => events.map(item => item.id);

test('the week follows seven Seoul calendar days and excludes already ended news', () => {
  const events = [
    event('just before window', { startsAt: '2026-11-12T14:59:59Z' }),
    event('ended this morning', { startsAt: '2026-11-13T00:00:00+09:00', endsAt: '2026-11-13T11:00:00+09:00' }),
    event('ongoing', { startsAt: '2026-11-12T10:00:00+09:00', endsAt: '2026-11-14T10:00:00+09:00' }),
    event('next day', { startsAt: '2026-11-13T15:00:00Z' }),
    event('last second', { startsAt: '2026-11-19T14:59:59Z' }),
    event('outside', { startsAt: '2026-11-19T15:00:00Z' }),
    event('undated'),
    event('completed', { startsAt: '2026-11-14T09:00:00+09:00', lifecycleStatus: 'completed' }),
  ];
  assert.deepEqual(ids(filterEvents(events, filters, now)), ['ongoing', 'next day', 'last second']);
});

test('all-day events remain visible until the end of their last Seoul date', () => {
  const oneDay = event('one day', { startsAt: '2026-11-12T15:00:00Z', allDay: true });
  const multipleDays = event('multiple days', { startsAt: '2026-11-10T15:00:00Z', endsAt: '2026-11-12T15:00:00Z', allDay: true });
  const previousDay = event('previous day', { startsAt: '2026-11-11T15:00:00Z', allDay: true });
  assert.deepEqual(ids(filterEvents([oneDay, multipleDays, previousDay], filters, now)), ['multiple days', 'one day']);
  assert.equal(isPastEvent(oneDay, Date.parse('2026-11-13T14:59:59.999Z')), false);
  assert.equal(isPastEvent(oneDay, Date.parse('2026-11-13T15:00:00Z')), true);
});

test('all upcoming news includes undated and cancelled announcements without mutating input', () => {
  const events = [
    event('undated'),
    event('invalid date', { startsAt: 'not-a-date' }),
    event('later', { startsAt: '2026-12-01T09:00:00+09:00' }),
    event('cancelled', { startsAt: '2026-11-14T09:00:00+09:00', lifecycleStatus: 'cancelled' }),
    event('past start only', { startsAt: '2026-11-12T09:00:00+09:00' }),
    event('completed undated', { lifecycleStatus: 'completed' }),
  ];
  const original = [...events];
  assert.deepEqual(ids(upcomingEvents(events, now)), ['cancelled', 'later', 'undated', 'invalid date']);
  assert.deepEqual(ids(filterEvents(events, { ...filters, period: 'all' }, now)), ['cancelled', 'later', 'undated', 'invalid date']);
  assert.deepEqual(events, original);
});

test('past news includes start-only and explicitly completed events, newest first', () => {
  const events = [
    event('older', { startsAt: '2026-11-01T09:00:00+09:00' }),
    event('recent', { startsAt: '2026-11-12T09:00:00+09:00' }),
    event('completed', { startsAt: '2026-11-13T09:00:00+09:00', lifecycleStatus: 'completed' }),
    event('upcoming', { startsAt: '2026-11-14T09:00:00+09:00' }),
  ];
  assert.deepEqual(ids(filterEvents(events, { ...filters, period: 'past' }, now)), ['completed', 'recent', 'older']);
  assert.deepEqual(ids(filterEvents([event('completed undated', { lifecycleStatus: 'completed' }), ...events],
    { ...filters, period: 'past' }, now)), ['completed', 'recent', 'older', 'completed undated']);
});

test('search combines category with title, translated category, description, place and target', () => {
  const events = [
    event('retreat', { title: 'WINTER 수련회', category: 'recruitment', description: '기도로 함께해요', location: '비전센터', target: '새가족' }),
    event('worship', { title: '예배', location: '본당' }),
  ];
  for (const query of [' winter ', '모집', '기도', '비전', '새가족']) {
    assert.deepEqual(ids(filterEvents(events, { ...filters, period: 'all', query }, now)), ['retreat']);
  }
  assert.deepEqual(ids(filterEvents(events, { ...filters, period: 'all', query: '행사' }, now)), ['worship']);
});

test('hashtag chips use actual tags and compose with search and period', () => {
  const events = [
    event('셀 OT', { startsAt: '2026-11-14T09:00:00+09:00', hashtags: ['셀', '믿음의 모험'] }),
    event('모험원 모집', { category: 'recruitment', hashtags: ['믿음의 모험'] }),
    event('지난 셀 모임', { startsAt: '2026-11-01T09:00:00+09:00', hashtags: ['셀'] }),
    event('태그 없는 셀 공지'),
  ];
  assert.deepEqual(listEventHashtags(events), ['믿음의 모험', '셀']);
  assert.deepEqual(ids(filterEvents(events, { ...filters, hashtag: '셀' }, now)), ['셀 OT']);
  assert.deepEqual(ids(filterEvents(events, { ...filters, period: 'all', hashtag: '믿음의 모험', query: '모집' }, now)), ['모험원 모집']);
  assert.deepEqual(ids(filterEvents(events, { ...filters, period: 'past', hashtag: '셀' }, now)), ['지난 셀 모임']);
  // Searching "all" also reaches past items, matching team news search.
  assert.deepEqual(ids(filterEvents(events, { ...filters, period: 'all', query: '#셀' }, now)), ['지난 셀 모임', '셀 OT']);
});

test('week labels cross month and year boundaries using Seoul dates', () => {
  assert.equal(weekRangeLabel(now), '11.13 – 11.19');
  assert.equal(weekRangeLabel(Date.parse('2026-12-30T15:00:00Z')), '12.31 – 1.06');
});

test('the month grid uses Seoul dates and pads weeks across leap days and year changes', () => {
  const february = Date.parse('2028-01-31T15:00:00Z');
  const { days, weeks } = eventCalendarMonth([], february);
  assert.equal(days.length, 29);
  assert.deepEqual(weeks[0].map(day => day?.number ?? null), [null, null, 1, 2, 3, 4, 5]);
  assert.deepEqual(weeks.at(-1).map(day => day?.number ?? null), [27, 28, 29, null, null, null, null]);
  assert.equal(shiftSeoulMonth(Date.parse('2026-12-31T12:00:00+09:00'), 1), Date.parse('2027-01-01T00:00:00+09:00'));
});

test('the calendar clips overlapping events to the displayed month and handles midnight end times', () => {
  const events = [
    event('retreat', { startsAt: '2026-10-30T10:00:00+09:00', endsAt: '2026-11-02T00:00:00+09:00', allDay: true }),
    event('meeting', { startsAt: '2026-11-01T10:00:00+09:00', endsAt: '2026-11-02T00:00:00+09:00', lifecycleStatus: 'completed' }),
    event('morning', { startsAt: '2026-11-01T15:00:00Z' }),
    event('before month', { startsAt: '2026-10-31T10:00:00+09:00', endsAt: '2026-11-01T00:00:00+09:00' }),
    event('after month', { startsAt: '2026-11-30T15:00:00Z' }),
    event('undated'),
    event('invalid date', { startsAt: 'not-a-date' }),
  ];
  const { days } = eventCalendarMonth(events, now);
  assert.deepEqual(days.filter(day => day.events.length).map(day => [day.number, ids(day.events)]), [
    [1, ['retreat', 'meeting']],
    [2, ['retreat', 'morning']],
  ]);
});

test('team news joins the swipe deck and search even when it has no dates', () => {
  const announcement = { id: 'new-team', title: '함께 정리해요', category: '봉사', description: '간식 배부', contact: '안내 데스크',
    startsAt: null, endsAt: null, allDay: true, imagePath: '/v1/news/images/test' };
  const past = { ...announcement, id: 'past-team', title: '촬영 교육', category: '미디어', description: '카메라 실습', contact: '미디어팀', startsAt: '2026-11-09T15:00:00Z', endsAt: '2026-11-10T15:00:00Z' };
  const items = [announcement, past, event('주일 예배', { startsAt: '2026-11-14T15:00:00Z' })];
  assert.deepEqual(ids(upcomingEvents(items, now)), ['주일 예배', 'new-team']);
  for (const query of ['정리', '봉사', '간식', '안내']) {
    assert.deepEqual(ids(filterEvents(items, { ...filters, period: 'all', query }, now)), ['new-team']);
  }
  assert.deepEqual(ids(filterEvents(items, { ...filters, period: 'all', query: '카메라' }, now)), ['past-team']);
  assert.deepEqual(ids(filterEvents(items, { ...filters, period: 'past', query: '카메라' }, now)), ['past-team']);
});
