import { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppIcon } from '@/components/app-icon';
import { AppText as Text } from '@/components/app-text';
import { eventHashtagColor } from '@/components/event-hashtags';
import { CompactEventCard } from '@/components/compact-event-card';
import { CompactNewsCard } from '@/components/team-news-card';
import { eventCalendarMonth, seoulDayStart, shiftSeoulMonth } from '@/domain/event-discovery';
import type { HomeItem } from '@/domain/types';
import { elevation, palette } from '@/theme/tokens';

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
const monthFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long' });
const dayFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' });
const maxDots = 3;

export type CalendarSelection = { month: number; date?: number };

/** Dot colours for a day: one per team hashtag, then a brand dot for untagged news. */
function dayColors(items: readonly HomeItem[]) {
  const colors: string[] = [];
  for (const item of items) {
    const tags = 'hashtags' in item ? item.hashtags ?? [] : [];
    const tagColors = tags.map(eventHashtagColor).filter((color): color is string => !!color);
    for (const color of tagColors.length ? tagColors : [palette.forest]) if (!colors.includes(color)) colors.push(color);
  }
  return colors;
}

/**
 * Month card + selected-day agenda (Weverse calendar card, Partiful "events on this day").
 * The selected day is a filled circle, today is a ring, and each team keeps its colour as a dot,
 * so the month reads as "which teams meet when" before anyone taps a day.
 */
export function EventCalendar({ events, now, selection, onSelect }: {
  events: readonly HomeItem[];
  now: number;
  selection: CalendarSelection | null;
  onSelect: (selection: CalendarSelection) => void;
}) {
  const today = seoulDayStart(now);
  const currentMonth = shiftSeoulMonth(today, 0);
  const month = selection?.month ?? currentMonth;
  const { days, weeks } = useMemo(() => eventCalendarMonth(events, month), [events, month]);
  const eventDays = days.filter(day => day.events.length > 0);
  const monthTotal = new Set(eventDays.flatMap(day => day.events.map(item => item.id))).size;
  const selected = days.find(day => day.date === selection?.date)
    ?? days.find(day => (month !== currentMonth || day.date >= today) && day.events.length > 0)
    ?? days.find(day => day.date === today)
    ?? days[0];
  const previousDay = [...eventDays].reverse().find(day => day.date < selected.date);
  const nextDay = eventDays.find(day => day.date > selected.date);

  return <View style={styles.calendar}>
    <View style={styles.panel}>
      <View style={styles.monthBar}>
        <View style={styles.monthCopy}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.month}>{monthFormat.format(month)}</Text>
          <Text style={styles.monthSummary}>{monthTotal ? `소식 ${monthTotal}건 · ${eventDays.length}일` : '등록된 소식 없음'}</Text>
        </View>
        <View style={styles.controls}>
          {(month !== currentMonth || selected.date !== today) && <Pressable accessibilityRole="button" accessibilityLabel="오늘 날짜 보기" onPress={() => onSelect({ month: currentMonth, date: today })} style={({ pressed }) => [styles.todayButton, pressed && styles.pressed]}>
            <Text style={styles.todayLabel}>오늘</Text>
          </Pressable>}
          <Pressable accessibilityRole="button" accessibilityLabel="이전 달" onPress={() => onSelect({ month: shiftSeoulMonth(month, -1) })} style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}>
            <AppIcon name="chevron-left" size={16} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="다음 달" onPress={() => onSelect({ month: shiftSeoulMonth(month, 1) })} style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}>
            <AppIcon name="chevron-right" size={16} />
          </Pressable>
        </View>
      </View>

      <View style={styles.week} aria-hidden>
        {weekdays.map((label, index) => <Text key={label} style={[styles.weekday, index === 0 && styles.sunday, index === 6 && styles.saturday]}>{label}</Text>)}
      </View>
      {weeks.map((week, index) => <View key={index} style={styles.week}>
        {week.map((day, weekday) => {
          if (!day) return <View key={weekday} style={styles.cell} />;
          const active = day.date === selected.date;
          const isToday = day.date === today;
          const past = day.date < today;
          const count = day.events.length;
          const colors = dayColors(day.events);
          const tags = [...new Set(day.events.flatMap(item => 'hashtags' in item ? item.hashtags ?? [] : []))];
          return <Pressable key={weekday} accessibilityRole="button" accessibilityState={{ selected: active }} aria-pressed={Platform.OS === 'web' ? active : undefined}
            accessibilityLabel={`${dayFormat.format(day.date)}${isToday ? ', 오늘' : ''}, ${count ? `소식 ${count}건` : '소식 없음'}${tags.length ? ', ' + tags.join(', ') : ''}`}
            onPress={() => onSelect({ month, date: day.date })} style={({ pressed }) => [styles.cell, pressed && styles.pressed]}>
            <View style={[styles.dayNumber, isToday && styles.todayRing, active && styles.selectedDay]}>
              <Text maxFontSizeMultiplier={1.5} style={[styles.dayText, past && !active && styles.pastText,
                weekday === 0 && styles.sunday, weekday === 6 && styles.saturday, isToday && styles.todayText, active && styles.selectedText]}>{day.number}</Text>
            </View>
            <View style={styles.marker} aria-hidden>
              {colors.slice(0, maxDots).map(color => <View key={color} style={[styles.dot, { backgroundColor: color }, past && styles.pastDot]} />)}
              {colors.length > maxDots && <Text style={styles.more}>+</Text>}
            </View>
          </Pressable>;
        })}
      </View>)}
    </View>

    <View style={styles.agenda}>
      <View style={styles.agendaHeading}>
        <Pressable accessibilityRole="button" accessibilityLabel="이전 소식 날짜" disabled={!previousDay}
          onPress={() => previousDay && onSelect({ month, date: previousDay.date })} style={({ pressed }) => [styles.dayStep, !previousDay && styles.disabled, pressed && styles.pressed]}>
          <AppIcon name="chevron-left" size={16} color={previousDay ? palette.ink : palette.muted} />
        </Pressable>
        <View style={styles.agendaCopy}>
          <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.agendaTitle}>{dayFormat.format(selected.date)}{selected.date === today ? ' · 오늘' : ''}</Text>
          <Text style={styles.agendaCount}>{selected.events.length ? `소식 ${selected.events.length}건` : '이 날은 소식이 없어요'}</Text>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="다음 소식 날짜" disabled={!nextDay}
          onPress={() => nextDay && onSelect({ month, date: nextDay.date })} style={({ pressed }) => [styles.dayStep, !nextDay && styles.disabled, pressed && styles.pressed]}>
          <AppIcon name="chevron-right" size={16} color={nextDay ? palette.ink : palette.muted} />
        </Pressable>
      </View>
      {selected.events.length > 0 ? selected.events.map(item => 'contact' in item
        ? <CompactNewsCard key={`news:${item.id}`} news={item} />
        : <CompactEventCard key={item.id} event={item} now={now} inCalendar />)
        : <View style={styles.empty}>
          <Text style={styles.emptyText}>{eventDays.length ? '점이 찍힌 날을 누르면 그날의 소식을 볼 수 있어요.' : '이번 달에 등록된 소식이 없어요.'}</Text>
          {nextDay && <Pressable accessibilityRole="button" onPress={() => onSelect({ month, date: nextDay.date })} style={({ pressed }) => [styles.nextLink, pressed && styles.pressed]}>
            <Text style={styles.nextLinkText}>다음 소식 {dayFormat.format(nextDay.date)}</Text>
            <AppIcon name="arrow-right" size={14} color={palette.forest} />
          </Pressable>}
        </View>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  calendar: { gap: 16 },
  panel: { paddingHorizontal: 10, paddingTop: 14, paddingBottom: 8, borderRadius: 22, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, ...elevation.card },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginHorizontal: 6, marginBottom: 10 },
  monthCopy: { flex: 1, minWidth: 0 },
  month: { color: palette.ink, fontSize: 20, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5, fontVariant: ['tabular-nums'] },
  monthSummary: { color: palette.muted, fontSize: 12, lineHeight: 18, fontWeight: '600', fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  todayButton: { minHeight: 36, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: palette.border, alignItems: 'center', justifyContent: 'center' },
  todayLabel: { color: palette.forestDark, fontSize: 13, lineHeight: 20, fontWeight: '700' },
  arrow: { width: 36, height: 36, borderRadius: 18, backgroundColor: palette.stone, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.7 },
  disabled: { opacity: 0.4 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', color: palette.muted, fontSize: 12, lineHeight: 24, fontWeight: '600' },
  cell: { flex: 1, minWidth: 0, minHeight: 50, paddingTop: 2, alignItems: 'center' },
  dayNumber: { width: 34, height: 34, borderRadius: 17, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderColor: 'transparent' },
  todayRing: { borderColor: palette.forest },
  selectedDay: { backgroundColor: palette.forestDark, borderColor: palette.forestDark },
  dayText: { color: palette.ink, fontSize: 15, lineHeight: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  pastText: { opacity: 0.45 },
  sunday: { color: palette.danger },
  saturday: { color: '#2F5BB7' },
  todayText: { color: palette.forest },
  selectedText: { color: palette.white, opacity: 1 },
  marker: { flexDirection: 'row', gap: 3, height: 10, marginTop: 3, alignItems: 'center', justifyContent: 'center' },
  dot: { width: 6, height: 6, borderRadius: 3 },
  pastDot: { opacity: 0.45 },
  more: { color: palette.muted, fontSize: 10, lineHeight: 10, fontWeight: '800' },
  agenda: { gap: 9 },
  agendaHeading: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  agendaCopy: { flex: 1, alignItems: 'center' },
  agendaTitle: { color: palette.ink, fontSize: 17, lineHeight: 24, fontWeight: '800' },
  agendaCount: { color: palette.muted, fontSize: 12, lineHeight: 18, fontWeight: '600' },
  dayStep: { width: 40, height: 40, borderRadius: 20, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  empty: { gap: 8, padding: 16, borderRadius: 18, backgroundColor: palette.sageLight, alignItems: 'center' },
  emptyText: { color: palette.muted, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  nextLink: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40 },
  nextLinkText: { color: palette.forest, fontSize: 14, lineHeight: 20, fontWeight: '700' },
});
