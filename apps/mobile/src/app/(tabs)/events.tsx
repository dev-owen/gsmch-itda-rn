import { useCallback, useMemo, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, StyleSheet, View, useWindowDimensions, type ScrollViewInstance } from 'react-native';
import { Image } from 'expo-image';
import { router } from 'expo-router';
import { AppText as Text, AppTextInput as TextInput } from '@/components/app-text';
import { AppIcon } from '@/components/app-icon';
import { useLaunchContentReady } from '@/components/app-launch';
import { CompactEventCard } from '@/components/compact-event-card';
import { EventCalendar, type CalendarSelection } from '@/components/event-calendar';
import { EventDeck } from '@/components/event-deck';
import { GreenGradient } from '@/components/green-gradient';
import { WelcomeArtwork } from '@/components/welcome-artwork';
import { Button, Chip, EmptyState, ErrorState, LoadingState, Screen } from '@/components/ui';
import { filterEvents, listEventHashtags, upcomingEvents, weekRangeLabel, type EventPeriod } from '@/domain/event-discovery';
import { useNow } from '@/hooks/use-now';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useResource } from '@/hooks/use-resource';
import { api } from '@/services/api';
import { useSession } from '@/services/session';
import { palette } from '@/theme/tokens';

const logo = require('../../../assets/images/launch-mark.png');
const periods = [
  { value: 'week', label: '이번 7일' },
  { value: 'all', label: '전체 소식' },
  { value: 'past', label: '지난 소식' },
] as const;
const views = [
  { value: 'calendar', label: '달력' },
  { value: 'list', label: '목록' },
] as const;

export default function EventsScreen() {
  const { user } = useSession();
  const scope = `${user?.id || 'public'}:${user?.isMemberVerified}:${user?.role}:${user?.status}`;
  const resource = useResource(useCallback(() => api.listEvents({ period: 'all' }), []), scope);
  useLaunchContentReady(scope, !resource.loading);
  const now = useNow();
  const reducedMotion = useReducedMotion();
  const { width, fontScale } = useWindowDimensions();
  const narrow = width < 360;
  const stackHero = fontScale > 1.3;
  const scrollRef = useRef<ScrollViewInstance>(null);
  const discoveryY = useRef(0);
  const [view, setView] = useState<'calendar' | 'list'>('calendar');
  const [calendarSelection, setCalendarSelection] = useState<CalendarSelection | null>(null);
  const [searchFocused, setSearchFocused] = useState(false);
  const [query, setQuery] = useState('');
  const [selectedHashtag, setHashtag] = useState<string | null>(null);
  const [period, setPeriod] = useState<EventPeriod>('week');
  const hashtags = useMemo(() => listEventHashtags(resource.data ?? []), [resource.data]);
  const hashtag = selectedHashtag && hashtags.includes(selectedHashtag) ? selectedHashtag : null;
  const deckEvents = useMemo(() => upcomingEvents(resource.data || [], now), [resource.data, now]);
  const filtered = useMemo(() => filterEvents(resource.data || [], { period, hashtag, query }, now), [resource.data, hashtag, period, query, now]);
  const filtering = !!query.trim() || !!hashtag;

  function resetFilters() {
    setQuery('');
    setHashtag(null);
    setPeriod('week');
  }

  return <Screen scrollRef={scrollRef} refreshing={resource.loading && !!resource.data} onRefresh={() => void resource.reload()}>
    <View style={styles.brandRow}>
      <View style={styles.brand}>
        <View style={styles.brandMark}><Image source={logo} style={styles.logo} contentFit="contain" aria-hidden /></View>
        <View style={styles.brandName}>
          <Text style={styles.wordmark}>잇다</Text>
          <Text style={styles.churchName}>선한목자 젊은이교회</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={user ? '내 계정 보기' : '로그인하기'} onPress={() => router.push(user ? '/account' : '/auth/sign-in')} style={({ pressed }) => [styles.accountButton, pressed && styles.pressed]}>
        <AppIcon name="user" size={20} />
      </Pressable>
    </View>

    <View style={[styles.hero, narrow && styles.narrowHero, stackHero && styles.stackedHero]}>
      <GreenGradient light />
      <View style={styles.heroCopy}>
        <Text style={styles.greeting}>{user?.name ? `${user.name}님, 반가워요` : '오늘도 반가워요!'}</Text>
        <Text accessibilityRole="header" style={[styles.headline, narrow && styles.narrowHeadline]}>{'함께할 소식을\n만나보세요'}</Text>
        <Button label="일정 보기" compact onPress={() => scrollRef.current?.scrollTo({ y: Math.max(0, discoveryY.current - 16), animated: !reducedMotion })} />
      </View>
      <WelcomeArtwork style={[styles.heroArt, narrow && styles.narrowArt]} />
    </View>

    {!resource.error && deckEvents.length > 0 && <EventDeck key={`${scope}:${deckEvents.map(event => event.id).join(',')}`} events={deckEvents} now={now} />}

    <View style={styles.discovery} onLayout={event => { discoveryY.current = event.nativeEvent.layout.y; }}>
      <View style={styles.discoveryHeading}>
        <Text accessibilityRole="header" style={styles.sectionTitle}>소식 모아보기</Text>
        <View style={styles.segment}>
          {views.map(item => {
            const selected = view === item.value;
            return <Pressable key={item.value} accessibilityRole="button" accessibilityState={{ selected }} aria-pressed={Platform.OS === 'web' ? selected : undefined} onPress={() => setView(item.value)}
              style={({ pressed }) => [styles.segmentButton, styles.viewButton, selected && styles.segmentSelected, pressed && styles.pressed]}>
              <Text style={[styles.segmentText, selected && styles.segmentTextSelected]}>{item.label}</Text>
            </Pressable>;
          })}
        </View>
      </View>
      {view === 'list' && <>
        <View style={styles.discoveryMeta}>
          {!resource.error && resource.data && <Text accessibilityLiveRegion="polite" style={styles.dateRange}>{filtered.length}개의 소식</Text>}
          {period === 'week' && <Text style={styles.dateRange}>{weekRangeLabel(now)}</Text>}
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
        <View style={styles.segment}>
          {periods.map(item => <Pressable key={item.value} accessibilityRole="button" accessibilityState={{ selected: period === item.value }} onPress={() => setPeriod(item.value)}
            style={({ pressed }) => [styles.segmentButton, period === item.value && styles.segmentSelected, pressed && styles.pressed]}>
            <Text style={[styles.segmentText, period === item.value && styles.segmentTextSelected]}>{item.label}</Text>
          </Pressable>)}
        </View>
        {hashtags.length > 0 && <ScrollView horizontal keyboardShouldPersistTaps="handled" showsHorizontalScrollIndicator={false} contentContainerStyle={styles.hashtags}>
          {hashtags.map(tag => <Chip key={tag} label={`#${tag}`} selected={hashtag === tag} onPress={() => setHashtag(hashtag === tag ? null : tag)} />)}
        </ScrollView>}
      </>}

      {resource.loading && !resource.data ? <LoadingState label="교회 일정을 불러오고 있어요" /> : resource.error ? <ErrorState message={resource.error} onRetry={() => void resource.reload()} />
        : view === 'calendar' ? <EventCalendar events={resource.data ?? []} now={now} selection={calendarSelection} onSelect={setCalendarSelection} />
        : filtered.length > 0 ? <View style={styles.feed}>
          {filtered.map(event => <CompactEventCard key={event.id} event={event} now={now} />)}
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
  brandRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  brand: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  brandMark: { width: 44, height: 44, borderRadius: 16, backgroundColor: palette.lime, alignItems: 'center', justifyContent: 'center' },
  logo: { width: 22, height: 22 },
  brandName: { flexShrink: 1, gap: 1 },
  wordmark: { fontSize: 23, lineHeight: 27, color: palette.forestDark, fontWeight: '800', letterSpacing: -0.7 },
  churchName: { color: palette.muted, fontSize: 11, lineHeight: 17 },
  accountButton: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, alignItems: 'center', justifyContent: 'center' },
  hero: { flexDirection: 'row', alignItems: 'center', borderRadius: 26, paddingVertical: 20, paddingLeft: 18, paddingRight: 10, minHeight: 190, overflow: 'hidden', backgroundColor: palette.sage },
  narrowHero: { minHeight: 166, paddingVertical: 16 },
  stackedHero: { flexDirection: 'column', alignItems: 'stretch', gap: 12, paddingHorizontal: 18 },
  heroCopy: { flex: 1, minWidth: 0, alignItems: 'flex-start', gap: 8 },
  greeting: { color: palette.forest, fontSize: 13, lineHeight: 19, fontWeight: '700' },
  headline: { color: palette.forestDark, fontSize: 29, lineHeight: 36, letterSpacing: -1.3, fontWeight: '800', marginBottom: 6 },
  narrowHeadline: { fontSize: 24, lineHeight: 30, letterSpacing: -0.8 },
  heroArt: { width: '44%', maxWidth: 208, aspectRatio: 1, marginLeft: 2, alignSelf: 'center' },
  narrowArt: { width: '36%' },
  discovery: { gap: 10, paddingTop: 2 },
  discoveryHeading: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, justifyContent: 'space-between', alignItems: 'center', marginBottom: 2 },
  discoveryMeta: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, alignItems: 'center' },
  sectionTitle: { color: palette.ink, fontSize: 21, lineHeight: 29, fontWeight: '800', letterSpacing: -0.6 },
  dateRange: { color: palette.muted, fontSize: 13, lineHeight: 20, fontVariant: ['tabular-nums'] },
  searchBar: { flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 16, minHeight: 50, paddingHorizontal: 14, backgroundColor: palette.stone, borderWidth: 1, borderColor: palette.stone },
  searchFocused: { backgroundColor: palette.surface, borderColor: palette.forest },
  searchInput: { flex: 1, paddingVertical: 10, paddingHorizontal: 0, minHeight: 48, color: palette.ink, fontSize: 15 },
  clearSearch: { minHeight: 44, minWidth: 44, alignItems: 'center', justifyContent: 'center' },
  clearSearchText: { fontSize: 12, color: palette.forest, fontWeight: '600' },
  segment: { flexDirection: 'row', gap: 3, padding: 3, backgroundColor: palette.stone, borderRadius: 25 },
  segmentButton: { flex: 1, minHeight: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4, paddingVertical: 8, borderWidth: 1, borderColor: 'transparent' },
  viewButton: { flex: 0, minWidth: 50, paddingHorizontal: 10 },
  segmentSelected: { backgroundColor: palette.sage, borderColor: palette.limeBorder },
  segmentText: { color: palette.muted, fontSize: 13, lineHeight: 21, fontWeight: '600', textAlign: 'center' },
  segmentTextSelected: { color: palette.forestDark, fontWeight: '800' },
  hashtags: { gap: 8, paddingVertical: 1 },
  feed: { gap: 9 },
});
