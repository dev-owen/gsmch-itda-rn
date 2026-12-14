import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { AppState, Keyboard, Pressable, ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect, useIsFocused, useNavigation } from 'expo-router';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { cancelAnimation, useAnimatedStyle, useSharedValue, withSpring, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN } from 'react-native-worklets';
import { AppIcon } from '@/components/app-icon';
import { AppText as Text } from '@/components/app-text';
import { announcementLinkLabel, openAnnouncementLink } from '@/components/announcement-links';
import { MinistryQuizCard } from '@/components/ministry-quiz-card';
import { MinistryQuizCelebration } from '@/components/ministry-quiz-celebration';
import { Button, Chip, Notice, Screen } from '@/components/ui';
import { getMinistryQuizProgress, type MinistryTeamId } from '@/domain/ministry-quizzes';
import { ministryTeams, type MinistryTeam } from '@/domain/ministry-teams';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { useAction, useResource } from '@/hooks/use-resource';
import { api } from '@/services/api';
import { recordActivity, useActivityProgress } from '@/services/activity-progress';
import { palette } from '@/theme/tokens';

const total = ministryTeams.length;
const slideGap = 10;
const neighbors = [-1, 0, 1];
const photoInterval = 1000;
const photoTransition = 280;

function teamIndex(page: number) {
  return ((page % total) + total) % total;
}

function TeamPhotos({ team, active }: { team: MinistryTeam; active: boolean }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const focused = useIsFocused();
  const reducedMotion = useReducedMotion();
  const photos = team.photos ?? [];
  const count = photos.length;
  const selected = Math.min(index, Math.max(0, count - 1));
  const photo = photos[selected];
  const playing = count > 1 && !paused && !reducedMotion;
  const rotating = active && focused && playing;
  const nextUrl = rotating ? photos[(selected + 1) % count]?.url : undefined;

  useEffect(() => {
    if (!rotating) return;
    let timer: ReturnType<typeof setInterval> | undefined;
    const updateTimer = (state: typeof AppState.currentState) => {
      clearInterval(timer);
      if (state === 'active') {
        timer = setInterval(() => setIndex(current => (Math.min(current, count - 1) + 1) % count), photoInterval);
      }
    };
    const subscription = AppState.addEventListener('change', updateTimer);
    updateTimer(AppState.currentState);
    return () => {
      clearInterval(timer);
      subscription.remove();
    };
  }, [count, rotating]);

  useEffect(() => {
    if (rotating && nextUrl && AppState.currentState === 'active') {
      void Image.prefetch(nextUrl, 'memory-disk').catch(() => {});
    }
  }, [nextUrl, rotating]);

  function stepPhoto(direction: number) {
    setPaused(true);
    setIndex(current => (Math.min(current, count - 1) + direction + count) % count);
  }

  return <>
    <Image source={photo?.url ?? team.photo} accessibilityLabel={photo?.altText ?? `${team.name} 사역 사진`}
      accessible={active} draggable={false} cachePolicy="memory-disk" transition={count > 1 && !reducedMotion ? photoTransition : 0}
      style={styles.photo} contentFit="cover" />
    {count > 1 && <View style={styles.photoNavigation}>
      <Pressable accessibilityRole="button" accessibilityLabel="이전 사진" onPress={() => stepPhoto(-1)}
        style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}>
        <AppIcon name="chevron-left" size={16} />
      </Pressable>
      <Text accessibilityLiveRegion={playing ? 'none' : 'polite'} style={styles.counter}>사진 {selected + 1} / {count}</Text>
      <Pressable accessibilityRole="button" accessibilityLabel="다음 사진" onPress={() => stepPhoto(1)}
        style={({ pressed }) => [styles.arrow, pressed && styles.pressed]}>
        <AppIcon name="chevron-right" size={16} />
      </Pressable>
      {!reducedMotion && <Pressable accessibilityRole="button" accessibilityLabel={paused ? '사진 자동 재생' : '사진 자동 재생 일시정지'}
        onPress={() => setPaused(value => !value)} style={({ pressed }) => [styles.arrow, styles.playback, pressed && styles.pressed]}>
        <Text style={styles.counter}>{paused ? '재생' : '일시정지'}</Text>
      </Pressable>}
    </View>}
  </>;
}

function TeamSlide({ team, page, active, width, position }: {
  team: MinistryTeam;
  page: number;
  active: boolean;
  width: SharedValue<number>;
  position: SharedValue<number>;
}) {
  const slideStyle = useAnimatedStyle(() => ({
    opacity: active || width.get() > 0 ? 1 : 0,
    transform: [{ translateX: (page - position.get()) * (width.get() + slideGap) }],
  }));

  return <Animated.View pointerEvents={active ? 'auto' : 'none'} aria-hidden={!active}
    accessibilityElementsHidden={!active} importantForAccessibility={active ? 'auto' : 'no-hide-descendants'}
    style={[styles.card, !active && styles.adjacentCard, slideStyle]}>
    <TeamPhotos key={team.id} team={team} active={active} />
    <View style={styles.cardContent}>
      <View style={styles.intro}>
        <Text accessibilityRole="header" style={styles.teamName}>{team.name}</Text>
        <Text style={styles.description}>{team.description}</Text>
      </View>
      {team.subteams.length > 0 && <View style={styles.subteams}>
        <Text accessibilityRole="header" style={styles.subheading}>{team.id === 'finance' || team.id === 'media' ? '팀 구성' : '서브팀 소개'}</Text>
        {team.subteams.map(([name, description], index) => <View key={index} style={styles.subteam}>
          <Text style={styles.subteamName}>{name}</Text>
          <Text style={styles.subteamDescription}>{description}</Text>
        </View>)}
      </View>}
    </View>
  </Animated.View>;
}

export default function MinistryScreen() {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [page, setPage] = useState(0);
  const [celebrating, setCelebrating] = useState(false);
  const navigation = useNavigation();
  const index = teamIndex(page);
  const resource = useResource(api.getMinistries);
  const { data, reload } = resource;
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const teams = useMemo(() => {
    const published = new Map(data?.map(team => [team.id, team]));
    return ministryTeams.map(team => {
      const update = published.get(team.id);
      return update ? { ...team, description: update.description, subteams: update.subteams,
        applicationUrl: update.applicationUrl, photos: update.photos } : team;
    });
  }, [data]);
  const team = teams[index];
  const applicationUrl = team.applicationUrl?.trim();
  const { solvedMinistryQuizzes } = useActivityProgress();
  const action = useAction();
  const width = useSharedValue(0);
  const position = useSharedValue(0);
  const dragStart = useSharedValue(0);
  const dragging = useSharedValue(false);
  const changingPage = useSharedValue(false);

  const changePage = useCallback((destination: number) => {
    Keyboard.dismiss();
    setPage(destination);
  }, []);

  useLayoutEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
    // The newly centered card is now in the layout and both neighbors are mounted.
    changingPage.set(false);
  }, [page, changingPage]);

  const snapTo = useCallback((destination: number, velocity = 0) => {
    'worklet';
    changingPage.set(destination !== page);
    position.set(withSpring(destination, {
      damping: 34, stiffness: 340, mass: 0.9, velocity, overshootClamping: true,
    }, finished => {
      if (finished && destination !== page) scheduleOnRN(changePage, destination);
    }));
  }, [changePage, page, position, changingPage]);

  const swipe = useMemo(() => Gesture.Pan()
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .maxPointers(1)
    .onStart(() => {
      if (!width.get() || changingPage.get()) return;
      cancelAnimation(position);
      dragStart.set(position.get());
      dragging.set(true);
    })
    .onUpdate(({ translationX }) => {
      if (!dragging.get()) return;
      const offset = dragStart.get() - page - translationX / (width.get() + slideGap);
      position.set(page + Math.max(-1, Math.min(1, offset)));
    })
    .onFinalize(({ translationX, velocityX }, success) => {
      if (!dragging.get()) return;
      dragging.set(false);
      const distance = Math.abs(translationX);
      const flick = distance >= 18 && translationX * velocityX > 0 && Math.abs(velocityX) >= 550;
      if (success && (distance >= Math.min(width.get() * 0.23, 100) || flick)) {
        snapTo(page + (translationX < 0 ? 1 : -1), -velocityX / (width.get() + slideGap));
      } else {
        snapTo(page);
      }
    }), [dragStart, dragging, page, position, changingPage, snapTo, width]);

  useFocusEffect(useCallback(() => { void recordActivity({ kind: 'team', id: team.id }); }, [team.id]));

  // Team chips: any team is one tap away instead of up to 5 arrow taps or swipes.
  const chipsRef = useRef<ScrollViewInstance>(null);
  const chipOffsets = useRef<number[]>([]);
  useEffect(() => {
    chipsRef.current?.scrollTo({ x: Math.max(0, (chipOffsets.current[index] ?? 0) - 40), animated: true });
  }, [index]);
  function jumpTo(target: number) {
    if (target === index || dragging.get() || changingPage.get()) return;
    const destination = page + target - index;
    cancelAnimation(position);
    position.set(destination);
    changePage(destination);
  }

  async function answerCorrectly(teamId: MinistryTeamId) {
    const updated = await recordActivity({ kind: 'ministryQuiz', id: teamId });
    if (updated && !updated.earnedLegacyQuizBadge && getMinistryQuizProgress(updated.solvedMinistryQuizzes).complete && navigation.isFocused()) {
      setCelebrating(true);
    }
  }

  return <Screen scrollRef={scrollRef} refreshing={resource.loading} onRefresh={() => void reload()}>
    <View style={styles.header}>
      <View style={styles.heading}>
        <Text style={styles.church}>선한목자 젊은이교회</Text>
        <Text accessibilityRole="header" style={styles.title}>팀 사역</Text>
      </View>
      <Pressable accessibilityRole="button" onPress={() => router.push('/activity-badges')}
        style={({ pressed }) => [styles.badgeLink, pressed && styles.pressed]}>
        <AppIcon name="bookmark" size={16} />
        <Text style={styles.badgeText}>내 배지</Text>
      </Pressable>
    </View>

    <View style={styles.carousel}>
      <ScrollView ref={chipsRef} horizontal showsHorizontalScrollIndicator={false} keyboardShouldPersistTaps="handled"
        style={styles.teamChipRail} contentContainerStyle={styles.teamChips}>
        {teams.map((item, position) => <View key={item.id} onLayout={event => { chipOffsets.current[position] = event.nativeEvent.layout.x; }}>
          <Chip label={item.name} selected={index === position} accessibilityLabel={`${total}개 팀 중 ${position + 1}번째, ${item.name}`} onPress={() => jumpTo(position)} />
        </View>)}
      </ScrollView>

      <GestureDetector gesture={swipe} touchAction="pan-y" userSelect="none">
        <View collapsable={false} style={styles.viewport} onLayout={event => width.set(event.nativeEvent.layout.width)}>
          {neighbors.map(offset => <TeamSlide key={page + offset} team={teams[teamIndex(page + offset)]} page={page + offset} active={offset === 0}
            width={width} position={position} />)}
        </View>
      </GestureDetector>
    </View>

    <MinistryQuizCard key={team.id} teamId={team.id} solved={solvedMinistryQuizzes} onCorrect={id => void answerCorrectly(id)} />
    <View style={styles.contact}>
      {applicationUrl ? <Button label={announcementLinkLabel(`${team.name} 신청하기`, applicationUrl)} icon="arrow-up-right" disabled={action.busy}
        onPress={() => void action.run(() => openAnnouncementLink(applicationUrl))} />
        : <View style={styles.pendingApply}><AppIcon name="clock" size={17} color={palette.muted} /><Text style={styles.contactNote}>{team.name} 신청 링크를 준비하고 있어요. 열리면 이 자리에 신청 버튼이 생겨요.</Text></View>}
    </View>
    {action.error && <Notice danger>{action.error}</Notice>}
    <MinistryQuizCelebration visible={celebrating} onClose={() => setCelebrating(false)}
      onViewBadges={() => {
        setCelebrating(false);
        router.push('/activity-badges');
      }} />
  </Screen>;
}

const styles = StyleSheet.create({
  header: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  heading: { gap: 3 },
  church: { fontSize: 13, lineHeight: 20, color: palette.forest, fontWeight: '700' },
  title: { fontSize: 31, lineHeight: 40, fontWeight: '800', letterSpacing: -1, color: palette.ink },
  badgeLink: { flexDirection: 'row', gap: 6, alignItems: 'center', minHeight: 44, paddingHorizontal: 13, borderRadius: 22, backgroundColor: palette.sageLight, borderWidth: 1, borderColor: palette.border },
  badgeText: { fontSize: 13, lineHeight: 20, color: palette.forestDark, fontWeight: '700' },
  carousel: { gap: 10 },
  navigation: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 9 },
  arrow: { height: 44, width: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
  pressed: { opacity: 0.68 },
  pagination: { alignItems: 'center', gap: 5 },
  counter: { fontSize: 13, lineHeight: 18, color: palette.muted, fontWeight: '700', fontVariant: ['tabular-nums'] },
  dots: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.limeBorder },
  activeDot: { width: 15, backgroundColor: palette.forest },
  viewport: { overflow: 'hidden' },
  card: { borderRadius: 24, borderColor: palette.border, borderWidth: 1, overflow: 'hidden', backgroundColor: palette.surface },
  adjacentCard: { position: 'absolute', top: 0, left: 0, right: 0 },
  photoNavigation: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'center', gap: 10, paddingTop: 5 },
  playback: { width: 'auto', minWidth: 70, paddingHorizontal: 10 },
  photo: { width: '100%', aspectRatio: 1.65, backgroundColor: palette.sage },
  cardContent: { padding: 17, gap: 18 },
  intro: { gap: 6 },
  teamName: { fontSize: 25, lineHeight: 34, fontWeight: '800', letterSpacing: -0.65, color: palette.forestDark },
  description: { fontSize: 15, lineHeight: 24, color: palette.ink },
  subteams: { gap: 8 },
  subheading: { fontSize: 17, lineHeight: 25, fontWeight: '800', color: palette.ink },
  subteam: { backgroundColor: palette.sageLight, borderRadius: 13, paddingHorizontal: 12, paddingVertical: 8, gap: 2 },
  subteamName: { fontSize: 14, lineHeight: 21, fontWeight: '700', color: palette.forestDark },
  subteamDescription: { fontSize: 13, lineHeight: 20, color: palette.muted },
  contact: { gap: 6 },
  contactNote: { flex: 1, fontSize: 13, lineHeight: 20, color: palette.muted },
  pendingApply: { flexDirection: 'row', alignItems: 'center', gap: 10, padding: 14, borderRadius: 16, backgroundColor: palette.stone },
  teamChipRail: { marginHorizontal: -20 },
  teamChips: { gap: 8, paddingHorizontal: 20 },
});
