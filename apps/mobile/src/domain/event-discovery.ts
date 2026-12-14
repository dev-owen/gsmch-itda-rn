import type { HomeItem } from './types';

export type EventPeriod = 'week' | 'all' | 'past';
export interface EventDiscoveryFilters { period: EventPeriod; hashtag: string | null; query: string }

const dayMs = 24 * 60 * 60 * 1000;
const seoulOffsetMs = 9 * 60 * 60 * 1000;

// Seoul has no daylight-saving changes. Use its calendar day even on devices abroad.
export function seoulDayStart(time: number) {
  return Math.floor((time + seoulOffsetMs) / dayMs) * dayMs - seoulOffsetMs;
}

function timestamp(value: string | null) {
  if (!value) return null;
  const time = Date.parse(value);
  return Number.isFinite(time) ? time : null;
}

function eventEnd(event: HomeItem) {
  const time = timestamp(event.endsAt) ?? timestamp(event.startsAt);
  if (time === null) return null;
  // An all-day event remains current through the last displayed calendar day.
  return event.allDay ? seoulDayStart(time) + dayMs - 1 : time;
}

export function isPastEvent(event: HomeItem, now: number) {
  const end = eventEnd(event);
  return ('lifecycleStatus' in event && event.lifecycleStatus === 'completed') || (end !== null && end < now);
}

/** Team news has no hashtags; events may. */
function hashtagsOf(item: HomeItem) {
  return 'hashtags' in item ? item.hashtags ?? [] : [];
}

function byStart(a: HomeItem, b: HomeItem, direction: 1 | -1 = 1) {
  const startA = timestamp(a.startsAt);
  const startB = timestamp(b.startsAt);
  if (startA === null) return startB === null ? 0 : 1;
  if (startB === null) return -1;
  return (startA - startB) * direction;
}

export function upcomingEvents<T extends HomeItem>(events: readonly T[], now: number) {
  return events.filter(event => !isPastEvent(event, now)).sort(byStart);
}

export function listEventHashtags(events: readonly HomeItem[]) {
  return [...new Set(events.flatMap(hashtagsOf))].sort((a, b) => a.localeCompare(b, 'ko-KR'));
}

/** Week is today plus six Seoul calendar days. All also includes undated news. */
export function filterEvents<T extends HomeItem>(events: readonly T[], filters: EventDiscoveryFilters, now: number) {
  const query = filters.query.trim().toLocaleLowerCase('ko-KR');
  const weekStart = seoulDayStart(now);
  const weekEnd = weekStart + 7 * dayMs;
  const matching = events.filter(event => {
    const past = isPastEvent(event, now);
    // A search in "all" also finds past news, so an old team notice is still reachable.
    if (filters.period === 'past' ? !past : past && (filters.period === 'week' || !query)) return false;
    if (filters.period === 'week') {
      const start = timestamp(event.startsAt);
      const end = eventEnd(event);
      if (start === null || start >= weekEnd || (end !== null && end < weekStart)) return false;
    }
    const tags = hashtagsOf(event);
    if (filters.hashtag && !tags.includes(filters.hashtag)) return false;
    const category = event.category === 'event' ? '행사' : event.category === 'recruitment' ? '모집' : event.category;
    const details = 'contact' in event ? [event.contact] : [event.location, event.target];
    return !query || [event.title, category, event.description, ...details, ...tags.map(tag => `#${tag}`)]
      .join(' ').toLocaleLowerCase('ko-KR').includes(query);
  });
  return matching.sort(filters.period === 'past' ? (a, b) => byStart(a, b, -1) : byStart);
}

export function weekRangeLabel(now: number) {
  const start = seoulDayStart(now);
  const format = (time: number) => {
    const date = new Date(time + seoulOffsetMs);
    return `${date.getUTCMonth() + 1}.${String(date.getUTCDate()).padStart(2, '0')}`;
  };
  return `${format(start)} – ${format(start + 6 * dayMs)}`;
}

export function shiftSeoulMonth(time: number, offset: number) {
  const date = new Date(time + seoulOffsetMs);
  date.setUTCMonth(date.getUTCMonth() + offset, 1);
  date.setUTCHours(0, 0, 0, 0);
  return date.getTime() - seoulOffsetMs;
}

export function eventCalendarMonth<T extends HomeItem>(events: readonly T[], time: number) {
  const start = shiftSeoulMonth(time, 0);
  const end = shiftSeoulMonth(start, 1);
  const days = Array.from({ length: (end - start) / dayMs }, (_, index) => ({
    date: start + index * dayMs,
    number: index + 1,
    events: [] as T[],
  }));

  for (const event of [...events].sort(byStart)) {
    const eventStart = timestamp(event.startsAt);
    if (eventStart === null || eventStart >= end) continue;
    const eventEnd = Math.max(eventStart, timestamp(event.endsAt) ?? eventStart);
    // A timed event ending at midnight occupies the previous day. All-day end dates are inclusive.
    const lastMoment = !event.allDay && eventEnd > eventStart ? eventEnd - 1 : eventEnd;
    const firstIndex = Math.max(0, (seoulDayStart(eventStart) - start) / dayMs);
    const lastIndex = Math.min(days.length - 1, (seoulDayStart(lastMoment) - start) / dayMs);
    for (let index = firstIndex; index <= lastIndex; index++) days[index].events.push(event);
  }

  const firstWeekday = new Date(start + seoulOffsetMs).getUTCDay();
  const cells = [...Array<null>(firstWeekday).fill(null), ...days];
  const weeks = Array.from({ length: Math.ceil(cells.length / 7) }, (_, week) =>
    Array.from({ length: 7 }, (_, weekday) => cells[week * 7 + weekday] ?? null));
  return { days, weeks };
}
