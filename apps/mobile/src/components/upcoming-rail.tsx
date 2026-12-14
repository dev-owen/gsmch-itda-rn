import { Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router } from 'expo-router';
import { AppText as Text } from '@/components/app-text';
import { AppIcon } from '@/components/app-icon';
import { categoryLabel, eventStatus, formatEventRange } from '@/components/event-card';
import { eventHashtagColor } from '@/components/event-hashtags';
import { formatNewsPeriod } from '@/components/team-news-card';
import type { EventItem, HomeItem, TeamNews } from '@/domain/types';
import { elevation, layout, palette } from '@/theme/tokens';

const cardGap = 12;

function dateParts(event: HomeItem) {
  const date = event.startsAt ? new Date(event.startsAt) : null;
  if (!date || Number.isNaN(date.getTime())) return { month: '일정', day: '미정' };
  const options = { timeZone: 'Asia/Seoul' } as const;
  return {
    month: new Intl.DateTimeFormat('ko-KR', { ...options, month: 'short' }).format(date),
    day: new Intl.DateTimeFormat('ko-KR', { ...options, day: 'numeric' }).format(date).replace(/일$/, ''),
  };
}

/**
 * Horizontal "다가오는 만남" rail. Every upcoming card is one scroll away and the next card peeks in,
 * so people can see that there is more without learning a swipe-deck gesture.
 */
export function UpcomingRail({ events, now }: { events: HomeItem[]; now: number }) {
  const { width } = useWindowDimensions();
  const contentWidth = Math.min(width, layout.maxWidth) - layout.gutter * 2;
  const cardWidth = events.length > 1 ? Math.min(300, Math.round(contentWidth * 0.82)) : contentWidth;
  if (!events.length) return null;

  return <View style={styles.section}>
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title}>다가오는 만남</Text>
      <Text style={styles.count}>{events.length}</Text>
    </View>
    <ScrollView horizontal showsHorizontalScrollIndicator={false} decelerationRate="fast" snapToInterval={cardWidth + cardGap} snapToAlignment="start"
      style={styles.rail} contentContainerStyle={styles.railContent}>
      {events.map(event => 'contact' in event
        ? <NewsRailCard key={`news:${event.id}`} news={event} width={cardWidth} />
        : <RailCard key={event.id} event={event} now={now} width={cardWidth} />)}
    </ScrollView>
  </View>;
}

/** Team news shares the rail so a leader's notice sits next to church events. */
function NewsRailCard({ news, width }: { news: TeamNews; width: number }) {
  const date = dateParts(news);
  const period = formatNewsPeriod(news) ?? '기간 없이 안내';
  return <Pressable accessibilityRole="button" accessibilityLabel={['팀 소식', news.category, news.title, period].join(', ')} accessibilityHint="팀 소식을 엽니다"
    onPress={() => router.push({ pathname: '/news/[id]', params: { id: news.id } })}
    style={({ pressed }) => [styles.card, { width }, pressed && styles.pressed]}>
    <View style={styles.cardTop}>
      <View style={[styles.dateTile, { backgroundColor: palette.sageLight }]}>
        {news.startsAt ? <><Text style={[styles.month, { color: palette.forest }]}>{date.month}</Text>
          <Text style={[styles.day, { color: palette.forest }]}>{date.day}</Text></>
          : <View style={styles.newsIcon}><AppIcon name="book" size={20} color={palette.forest} /></View>}
      </View>
      <View style={styles.copy}>
        <Text style={styles.category}>팀 소식 · {news.category}</Text>
        <Text numberOfLines={2} style={styles.cardTitle}>{news.title}</Text>
      </View>
    </View>
    <View style={styles.meta}>
      <View style={styles.metaRow}><AppIcon name="clock" size={14} color={palette.muted} /><Text numberOfLines={1} style={styles.metaText}>{period}</Text></View>
      <View style={styles.metaRow}><AppIcon name="phone" size={14} color={palette.muted} /><Text numberOfLines={1} style={styles.metaText}>{news.contact}</Text></View>
    </View>
  </Pressable>;
}

function RailCard({ event, now, width }: { event: EventItem; now: number; width: number }) {
  const status = eventStatus(event, now);
  const range = formatEventRange(event);
  const date = dateParts(event);
  const accent = eventHashtagColor(event.hashtags?.[0] ?? '') ?? palette.forest;
  const location = event.location || '장소 추후 안내';
  const label = [event.isDemo && '가상 행사', event.title, range, location, status.label].filter(Boolean).join(', ');
  return <Pressable accessibilityRole="button" accessibilityLabel={label} accessibilityHint="행사 상세 안내를 엽니다"
    onPress={() => router.push({ pathname: '/events/[id]', params: { id: event.id } })}
    style={({ pressed }) => [styles.card, { width }, pressed && styles.pressed]}>
    <View style={styles.cardTop}>
      <View style={[styles.dateTile, { backgroundColor: accent + '14' }]}>
        <Text style={[styles.month, { color: accent }]}>{date.month}</Text>
        <Text style={[styles.day, { color: accent }]}>{date.day}</Text>
      </View>
      <View style={styles.copy}>
        <Text style={styles.category}>{event.isDemo ? '가상 행사 · ' : ''}{categoryLabel(event.category)}{event.hashtags?.[0] ? ` · #${event.hashtags[0]}` : ''}</Text>
        <Text numberOfLines={2} style={styles.cardTitle}>{event.title}</Text>
      </View>
    </View>
    <View style={styles.meta}>
      <View style={styles.metaRow}><AppIcon name="clock" size={14} color={palette.muted} /><Text numberOfLines={1} style={styles.metaText}>{range}</Text></View>
      <View style={styles.metaRow}><AppIcon name="map-pin" size={14} color={palette.muted} /><Text numberOfLines={1} style={styles.metaText}>{location}</Text></View>
    </View>
    {status.tone === 'red' && <Text style={styles.cancelled}>{status.label}</Text>}
  </Pressable>;
}

const styles = StyleSheet.create({
  section: { gap: 10 },
  heading: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  title: { color: palette.ink, fontSize: 20, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5 },
  count: { color: palette.muted, fontSize: 15, lineHeight: 22, fontWeight: '700', fontVariant: ['tabular-nums'] },
  rail: { marginHorizontal: -layout.gutter, overflow: 'visible' },
  railContent: { gap: cardGap, paddingHorizontal: layout.gutter, paddingBottom: 6 },
  card: { padding: 16, gap: 12, borderRadius: 20, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, ...elevation.card },
  pressed: { opacity: 0.8 },
  cardTop: { flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  dateTile: { width: 50, paddingVertical: 6, borderRadius: 14, alignItems: 'center' },
  month: { fontSize: 11, lineHeight: 16, fontWeight: '700' },
  day: { fontSize: 22, lineHeight: 27, fontWeight: '800', fontVariant: ['tabular-nums'] },
  copy: { flex: 1, minWidth: 0, gap: 2 },
  category: { color: palette.muted, fontSize: 12, lineHeight: 18, fontWeight: '600' },
  cardTitle: { color: palette.ink, fontSize: 17, lineHeight: 24, fontWeight: '800', letterSpacing: -0.4 },
  meta: { gap: 4 },
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  metaText: { flex: 1, color: palette.muted, fontSize: 13, lineHeight: 19 },
  newsIcon: { height: 43, alignItems: 'center', justifyContent: 'center' },
  cancelled: { color: palette.danger, fontSize: 12, lineHeight: 18, fontWeight: '700' },
});
