import { useMemo } from 'react';
import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppIcon } from '@/components/app-icon';
import { AppText as Text } from '@/components/app-text';
import { eventHashtagColor } from '@/components/event-hashtags';
import { CompactEventCard } from '@/components/compact-event-card';
import { eventCalendarMonth, seoulDayStart, shiftSeoulMonth } from '@/domain/event-discovery';
import type { EventItem } from '@/domain/types';
import { palette } from '@/theme/tokens';

const weekdays = ['일', '월', '화', '수', '목', '금', '토'];
const monthFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric', month: 'long' });
const dayFormat = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'long', day: 'numeric', weekday: 'short' });

export type CalendarSelection = { month: number; date?: number };

export function EventCalendar({ events, now, selection, onSelect }: {
  events: readonly EventItem[];
  now: number;
  selection: CalendarSelection | null;
  onSelect: (selection: CalendarSelection) => void;
}) {
  const today = seoulDayStart(now);
  const currentMonth = shiftSeoulMonth(today, 0);
  const month = selection?.month ?? currentMonth;
  const { days, weeks } = useMemo(() => eventCalendarMonth(events, month), [events, month]);
  const hasEvents = days.some(day => day.events.length > 0);
  const selected = days.find(day => day.date === selection?.date)
    ?? days.find(day => (month !== currentMonth || day.date >= today) && day.events.length > 0)
    ?? days.find(day => day.date === today)
    ?? days[0];

  return <View style={styles.calendar}>
    <View style={styles.panel}>
      <View style={styles.monthBar}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.month}>{monthFormat.format(month)}</Text>
        <View style={styles.controls}>
          <Pressable accessibilityRole="button" accessibilityLabel="오늘 날짜 보기" onPress={() => onSelect({ month: currentMonth, date: today })} style={({ pressed }) => [styles.control, styles.todayButton, pressed && styles.pressed]}>
            <Text style={styles.todayLabel}>오늘</Text>
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="이전 달" onPress={() => onSelect({ month: shiftSeoulMonth(month, -1) })} style={({ pressed }) => [styles.control, styles.arrow, pressed && styles.pressed]}>
            <AppIcon name="chevron-left" size={16} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="다음 달" onPress={() => onSelect({ month: shiftSeoulMonth(month, 1) })} style={({ pressed }) => [styles.control, styles.arrow, pressed && styles.pressed]}>
            <AppIcon name="chevron-right" size={16} />
          </Pressable>
        </View>
      </View>

      <View style={styles.week} aria-hidden>
        {weekdays.map(label => <Text key={label} style={styles.weekday}>{label}</Text>)}
      </View>
      {weeks.map((week, index) => <View key={index} style={styles.week}>
        {week.map((day, weekday) => {
          if (!day) return <View key={weekday} style={styles.cell} />;
          const active = day.date === selected.date;
          const isToday = day.date === today;
          const count = day.events.length;
          const tags = [...new Set(day.events.flatMap(event => event.hashtags ?? []))];
          return <Pressable key={weekday} accessibilityRole="button" accessibilityState={{ selected: active }} aria-pressed={Platform.OS === 'web' ? active : undefined}
            accessibilityLabel={`${dayFormat.format(day.date)}${isToday ? ', 오늘' : ''}, ${count ? `소식 ${count}건` : '소식 없음'}${tags.length ? ', ' + tags.join(', ') : ''}`}
            onPress={() => onSelect({ month, date: day.date })} style={({ pressed }) => [styles.cell, active && styles.selected, pressed && styles.pressed]}>
            <View style={[styles.dayNumber, isToday && styles.todayNumber]}>
              <Text maxFontSizeMultiplier={1.5} style={[styles.dayText, weekday === 0 && styles.sunday, isToday && styles.todayText]}>{day.number}</Text>
            </View>
            <View style={styles.marker}>
              {count === 1 && tags.length === 0 && <View style={styles.dot} />}
              {count > 1 && <Text maxFontSizeMultiplier={1.5} style={styles.count}>{count > 9 ? '9+' : count}</Text>}
              {tags.length > 0 && <View style={styles.tags} aria-hidden>
                {tags.map(tag => {
                  const color = eventHashtagColor(tag);
                  return color && <View key={tag} style={[styles.dot, { backgroundColor: color }]} />;
                })}
              </View>}
            </View>
          </Pressable>;
        })}
      </View>)}
    </View>

    <View style={styles.agenda}>
      <View style={styles.agendaHeading}>
        <Text accessibilityRole="header" accessibilityLiveRegion="polite" style={styles.agendaTitle}>{dayFormat.format(selected.date)}</Text>
        {selected.events.length > 0 && <Text style={styles.agendaCount}>{selected.events.length}건</Text>}
      </View>
      {selected.events.length > 0 ? selected.events.map(event => <CompactEventCard key={event.id} event={event} now={now} inCalendar />)
        : <Text style={styles.empty}>{hasEvents ? '이 날의 일정이 없어요.' : '이번 달에 등록된 일정이 없어요.'}</Text>}
    </View>
  </View>;
}

const styles = StyleSheet.create({
  calendar: { gap: 14 },
  panel: { padding: 8, borderRadius: 22, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface },
  monthBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', columnGap: 8, marginLeft: 8, marginBottom: 5 },
  month: { color: palette.ink, fontSize: 18, lineHeight: 26, fontWeight: '800', fontVariant: ['tabular-nums'] },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 1 },
  control: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  todayButton: { paddingHorizontal: 7 },
  todayLabel: { color: palette.forest, fontSize: 13, lineHeight: 20, fontWeight: '700' },
  arrow: { borderRadius: 14, backgroundColor: palette.sageLight },
  pressed: { opacity: 0.7 },
  week: { flexDirection: 'row' },
  weekday: { flex: 1, textAlign: 'center', color: palette.muted, fontSize: 12, lineHeight: 23, fontWeight: '600' },
  cell: { flex: 1, minWidth: 0, minHeight: 44, paddingVertical: 2, alignItems: 'center', justifyContent: 'center', borderRadius: 12, borderWidth: 1, borderColor: 'transparent' },
  selected: { backgroundColor: palette.sage, borderColor: palette.limeBorder },
  dayNumber: { minWidth: 24, paddingHorizontal: 2, alignItems: 'center', borderRadius: 14 },
  todayNumber: { backgroundColor: palette.forest },
  dayText: { color: palette.ink, fontSize: 14, lineHeight: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  sunday: { color: palette.danger },
  todayText: { color: palette.white },
  marker: { minHeight: 16, justifyContent: 'center', alignItems: 'center' },
  tags: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'center', gap: 2, maxWidth: 33, paddingVertical: 2 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.forest },
  count: { minWidth: 16, textAlign: 'center', paddingHorizontal: 3, backgroundColor: palette.forestLight, borderRadius: 8, color: palette.forestDark, fontSize: 10, lineHeight: 14, fontWeight: '800' },
  agenda: { gap: 8 },
  agendaHeading: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', gap: 8 },
  agendaTitle: { color: palette.ink, fontSize: 16, lineHeight: 24, fontWeight: '800' },
  agendaCount: { color: palette.forest, fontSize: 13, lineHeight: 20, fontWeight: '700' },
  empty: { padding: 14, borderRadius: 16, backgroundColor: palette.sageLight, color: palette.muted, fontSize: 14, lineHeight: 22 },
});
