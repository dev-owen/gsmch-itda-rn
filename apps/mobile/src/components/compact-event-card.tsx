import { Pressable, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { AppText as Text } from '@/components/app-text';
import { EventHashtags, eventHashtagColor } from '@/components/event-hashtags';
import { AppIcon } from '@/components/app-icon';
import { categoryLabel, eventStatus, formatEventRange } from '@/components/event-card';
import type { EventItem } from '@/domain/types';
import { seoulDayStart } from '@/domain/event-discovery';
import { elevation, palette } from '@/theme/tokens';

function compactDate(event: EventItem) {
  const date = event.startsAt ? new Date(event.startsAt) : null;
  if (!date || Number.isNaN(date.getTime())) return { month: '일정', day: '미정', time: '일정 추후 안내' };
  const options = { timeZone: 'Asia/Seoul' };
  return {
    month: new Intl.DateTimeFormat('ko-KR', { ...options, month: 'short' }).format(date),
    day: new Intl.DateTimeFormat('ko-KR', { ...options, day: 'numeric' }).format(date).replace(/일$/, ''),
    time: event.allDay ? '종일' : new Intl.DateTimeFormat('ko-KR', { ...options, hour: 'numeric', minute: '2-digit' }).format(date),
  };
}

export function CompactEventCard({ event, now, inCalendar = false }: { event: EventItem; now: number; inCalendar?: boolean }) {
  const accent = event.hashtags?.length ? eventHashtagColor(event.hashtags[0]) : undefined;
  const status = eventStatus(event, now);
  const date = compactDate(event);
  const range = formatEventRange(event);
  const spansDays = inCalendar && event.startsAt && event.endsAt
    && seoulDayStart(Date.parse(event.startsAt)) < seoulDayStart(Date.parse(event.endsAt));
  const location = event.location || '장소 추후 안내';
  const metadata = [event.isDemo && '가상 행사', categoryLabel(event.category), spansDays ? range : date.time, location].filter(Boolean).join(' · ');
  const label = [event.isDemo && '가상 행사', event.title, range, location, status.label, ...(event.hashtags ?? [])].filter(Boolean).join(', ');

  return <Pressable
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityHint="소식의 자세한 안내를 엽니다"
    onPress={() => router.push({ pathname: '/events/[id]', params: { id: event.id } })}
    style={({ pressed }) => [styles.card, inCalendar && styles.calendarCard, pressed && styles.pressed]}
  >
    {!inCalendar && <View style={[styles.dateTile, event.category === 'recruitment' && styles.peachTile, accent && { backgroundColor: accent + '14' }]} accessible={false}>
      <Text style={[styles.month, accent && { color: accent }]}>{date.month}</Text>
      <Text style={[styles.day, date.day === '미정' && styles.undated, accent && { color: accent }]}>{date.day}</Text>
    </View>}
    <View style={styles.copy}>
      <Text numberOfLines={2} style={styles.title}>{event.title}</Text>
      <Text numberOfLines={2} style={styles.metadata}>{metadata}</Text>
      <EventHashtags tags={event.hashtags} />
      {status.label !== '일정 안내' && <Text style={[styles.status, status.tone === 'red' && styles.cancelled]}>{status.label}</Text>}
    </View>
    <View style={styles.trailing}>
      <AppIcon name="chevron-right" size={13} color={palette.muted} />
    </View>
  </Pressable>;
}

const styles = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 84, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, ...elevation.card },
  calendarCard: { minHeight: 72, borderRadius: 16 },
  pressed: { opacity: 0.75 },
  dateTile: { width: 52, minHeight: 64, alignItems: 'center', justifyContent: 'center', paddingVertical: 8, borderRadius: 16, backgroundColor: palette.sageLight },
  peachTile: { backgroundColor: palette.accentLight },
  month: { color: palette.forest, fontSize: 12, lineHeight: 18 },
  day: { color: palette.forestDark, fontSize: 25, lineHeight: 31, fontWeight: '700', fontVariant: ['tabular-nums'] },
  undated: { fontSize: 14 },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  title: { color: palette.ink, fontSize: 16, lineHeight: 24, fontWeight: '700', letterSpacing: -0.3 },
  metadata: { color: palette.muted, fontSize: 12, lineHeight: 20 },
  trailing: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  status: { alignSelf: 'flex-start', color: palette.muted, fontSize: 12, lineHeight: 20 },
  cancelled: { color: palette.danger },
});
