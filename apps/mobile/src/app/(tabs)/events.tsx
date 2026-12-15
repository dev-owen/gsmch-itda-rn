import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { AppText as Text, AppTextInput as TextInput } from '@/components/app-text';
import { AppIcon } from '@/components/app-icon';
import { useLaunchContentReady } from '@/components/app-launch';
import { CompactEventCard } from '@/components/compact-event-card';
import { EventCalendar, type CalendarSelection } from '@/components/event-calendar';
import { CompactNewsCard } from '@/components/team-news-card';
import { UpcomingRail } from '@/components/upcoming-rail';
import { HashtagChip } from '@/components/event-hashtags';
import { Button, Chip, EmptyState, ErrorState, LoadingState, Screen } from '@/components/ui';
import { filterEvents, listEventHashtags, upcomingEvents, weekRangeLabel, type EventPeriod } from '@/domain/event-discovery';
import { useNow } from '@/hooks/use-now';
import { useResource } from '@/hooks/use-resource';
import { api } from '@/services/api';
import { eventsCache, newsCache } from '@/services/public-content';
import { useSession } from '@/services/session';
import { palette } from '@/theme/tokens';

const logo = require('../../../assets/images/launch-mark.png');
const periods = [
  { value: 'week', label: '이번 7일' },
  { value: 'all', label: '전체' },
  { value: 'past', label: '지난 소식' },
] as const;

export default function EventsScreen() {
  const { user } = useSession();
  const scope = `${user?.id || 'public'}:${user?.isMemberVerified}:${user?.role}:${user?.status}`;
  const resource = useResource(useCallback(() => api.listEvents({ period: 'all' }), []), scope, eventsCache.list);
  const news = useResource(api.listNews, '', newsCache.list);
  useLaunchContentReady(scope, (!resource.loading || !!resource.data) && (!news.loading || !!news.data));
  const now = useNow();
  // List first (search + filters ready), calendar one tap away.
  const [view, setView] = useState<'calendar' | 'list'>('list');
  const [calendarSelection, setCalendarSelection] = useState<CalendarSelection | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedHashtag, setHashtag] = useState<string | null>(null);
  const [period, setPeriod] = useState<EventPeriod>('week');
  const events = useMemo(() => resource.data ?? [], [resource.data]);
  // Leader-written team news joins the rail, search and list; the calendar stays for church events.
  const items = useMemo(() => [...events, ...(news.data ?? [])], [events, news.data]);
  const hashtags = useMemo(() => listEventHashtags(events), [events]);
  const hashtag = selectedHashtag && hashtags.includes(selectedHashtag) ? selectedHashtag : null;
  const railEvents = useMemo(() => upcomingEvents(items, now), [items, now]);
  const filtered = useMemo(() => filterEvents(items, { period, hashtag, query }, now), [items, hashtag, period, query, now]);
  const periodCounts = useMemo(() => Object.fromEntries(periods.map(item => [item.value, filterEvents(items, { period: item.value, hashtag, query }, now).length])) as Record<EventPeriod, number>, [items, hashtag, query, now]);
  const filtering = !!query.trim() || !!hashtag;
  // Searching or picking a filter always shows matching results, whichever view was open.
  const showList = view === 'list' || filtering;
  // Each tag shows how many items it would leave (the whole calendar when it is open); busy teams come first.
  const countPeriod: EventPeriod = showList ? period : 'all';
  const tagCounts = useMemo(() => Object.fromEntries(hashtags.map(tag => [tag, filterEvents(items, { period: countPeriod, hashtag: tag, query }, now).length])) as Record<string, number>, [items, hashtags, countPeriod, query, now]);
  const sortedTags = useMemo(() => [...hashtags].sort((a, b) => (tagCounts[b] > 0 ? 1 : 0) - (tagCounts[a] > 0 ? 1 : 0)), [hashtags, tagCounts]);

  function resetFilters() {
    setQuery('');
    setHashtag(null);
    setPeriod('week');
  }
  function choosePeriod(value: EventPeriod) {
    setPeriod(value);
    setView('list');
  }

  const refresh = () => { void resource.reload(); void news.reload(); };
  return <Screen showingSaved={resource.showingSaved || news.showingSaved} refreshing={(resource.loading && !!resource.data) || (news.loading && !!news.data)} onRefresh={refresh}>
    <View style={styles.header}>
      <View style={styles.headerCopy}>
        <View style={styles.brandLine}>
          <View style={styles.brandMark}><Image source={logo} style={styles.logo} contentFit="contain" aria-hidden /></View>
          <Text style={styles.churchName}>선한목자 젊은이교회</Text>
        </View>
        <Text accessibilityRole="header" style={styles.title}>소식</Text>
        <Text style={styles.greeting}>{user?.name ? `${user.name}님, 이번 주 함께할 소식이에요` : '이번 주 함께할 소식을 모았어요'}</Text>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={user ? '내 계정 보기' : '로그인하기'} onPress={() => router.push(user ? '/account' : '/auth/sign-in')} style={({ pressed }) => [styles.accountButton, pressed && styles.pressed]}>
        {user?.profileImageUrl ? <Image source={user.profileImageUrl} style={styles.avatar} contentFit="cover" aria-hidden /> : <AppIcon name="user" size={20} />}
      </Pressable>
    </View>

    <UpcomingRail events={railEvents} now={now} />

    <View style={styles.discovery}>
      <View style={styles.discoveryHeading}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>소식 모아보기</Text>
        <Pressable accessibilityRole="button" accessibilityLabel={showList ? '달력으로 보기' : '목록으로 보기'}
          onPress={() => { if (showList) { setQuery(''); setHashtag(null); setView('calendar'); } else setView('list'); }}
          style={({ pressed }) => [styles.viewToggle, pressed && styles.pressed]}>
          <AppIcon name={showList ? 'calendar' : 'search'} size={16} />
          <Text style={styles.viewToggleText}>{showList ? '달력' : '목록'}</Text>
        </Pressable>
      </View>
      <View style={[styles.searchBar, searchFocused && styles.searchFocused]}>
        <AppIcon name="search" size={19} color={palette.muted} />
        <TextInput
          accessibilityLabel="소식 검색"
          placeholder="제목, 장소, 내용으로 검색"
          placeholderTextColor={palette.placeholder}
          value={query}
          onChangeText={setQuery}
          onFocus={() => setSearchFocused(true)}
          onBlur={() => setSearchFocused(false)}
          returnKeyType="search"
          style={styles.searchInput}
        />
        {!!query && <Pressable accessibilityRole="button" accessibilityLabel="검색어 지우기" onPress={() => setQuery('')} style={styles.clearSearch}>
          <Text style={styles.clearSearchText}>지우기</Text>
        </Pressable>}
      </View>
      <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.chipRail} contentContainerStyle={styles.chips}>
        {periods.map(item => <Chip key={item.value} label={item.label} count={resource.data ? periodCounts[item.value] : undefined}
          accessibilityLabel={`${item.label}${resource.data ? `, ${periodCounts[item.value]}개` : ''}`}
          selected={showList && period === item.value} onPress={() => choosePeriod(item.value)} />)}
      </ScrollView>
      {hashtags.length > 0 && <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} style={styles.chipRail} contentContainerStyle={styles.chips}
        accessibilityLabel="팀 해시태그로 거르기">
        {sortedTags.map(tag => <HashtagChip key={tag} tag={tag} count={resource.data ? tagCounts[tag] : undefined} selected={hashtag === tag} onPress={() => setHashtag(hashtag === tag ? null : tag)} />)}
      </ScrollView>}
      {showList && period === 'week' && !filtering && <Text style={styles.dateRange}>{weekRangeLabel(now)}</Text>}
      {news.error && <ErrorState message="팀 소식을 불러오지 못했어요." onRetry={() => void news.reload()} />}
      {resource.error && <ErrorState message={resource.error} onRetry={() => void resource.reload()} />}

      {resource.loading && !resource.data && !items.length ? <LoadingState label="교회 일정을 불러오고 있어요" /> : resource.error && !items.length ? null
        : !showList ? <EventCalendar events={items} now={now} selection={calendarSelection} onSelect={setCalendarSelection} />
        : filtered.length > 0 ? <View style={styles.feed} accessibilityLiveRegion="polite">
          {filtered.map(item => 'contact' in item
            ? <CompactNewsCard key={`news:${item.id}`} news={item} />
            : <CompactEventCard key={item.id} event={item} now={now} />)}
        </View> : <EmptyState
          title={filtering ? '조건에 맞는 소식이 없어요' : period === 'week' ? '이번 7일은 등록된 일정이 없어요' : period === 'past' ? '아직 지난 소식이 없어요' : '다음 만남을 준비하고 있어요'}
          description={filtering ? '검색어, 기간 또는 해시태그를 바꿔 다시 찾아보세요.' : period === 'week' ? '전체 소식에서 앞으로의 만남을 확인할 수 있어요.' : '새로운 소식이 등록되면 이곳에서 확인할 수 있어요.'}
          action={filtering ? <Button label="필터 초기화" variant="secondary" onPress={resetFilters} /> : period === 'week' ? <Button label="전체 소식 보기" variant="secondary" onPress={() => setPeriod('all')} /> : undefined}
        />}
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.75 },
  header: { flexDirection: 'row', alignItems: 'flex-start', justifyContent: 'space-between', gap: 12, paddingTop: 4 },
  headerCopy: { flex: 1, minWidth: 0, gap: 2 },
  brandLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 4 },
  brandMark: { width: 22, height: 22, borderRadius: 7, backgroundColor: palette.lime, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 12, height: 12 },
  churchName: { color: palette.muted, fontSize: 12, lineHeight: 18, fontWeight: '600' },
  title: { color: palette.ink, fontSize: 32, lineHeight: 40, fontWeight: '800', letterSpacing: -1 },
  greeting: { color: palette.muted, fontSize: 14, lineHeight: 21 },
  accountButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatar: { width: '100%', height: '100%' },
  discovery: { gap: 12, paddingTop: 2 },
  discoveryHeading: { flexDirection: 'row', gap: 8, justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { color: palette.ink, fontSize: 20, lineHeight: 28, fontWeight: '800', letterSpacing: -0.5 },
  viewToggle: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 14, borderRadius: 20, backgroundColor: palette.sageLight },
  viewToggleText: { color: palette.forestDark, fontSize: 13, lineHeight: 20, fontWeight: '700' },
  dateRange: { color: palette.muted, fontSize: 12, lineHeight: 18, fontVariant: ['tabular-nums'], marginTop: -4 },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, minHeight: 48, paddingHorizontal: 14, backgroundColor: palette.stone, borderWidth: 1, borderColor: palette.stone },
  searchFocused: { backgroundColor: palette.surface, borderColor: palette.forest },
  searchInput: { flex: 1, paddingVertical: 10, paddingHorizontal: 0, minHeight: 46, color: palette.ink, fontSize: 15 },
  clearSearch: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  clearSearchText: { fontSize: 12, color: palette.forest, fontWeight: '600' },
  chipRail: { marginHorizontal: -20 },
  chips: { gap: 8, paddingHorizontal: 20, alignItems: 'center' },
  feed: { gap: 9 },
});
