import { useCallback, useLayoutEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from 'react-native-reanimated';
import { scheduleOnRN, scheduleOnUI } from 'react-native-worklets';
import { router } from 'expo-router';
import { AppText as Text } from '@/components/app-text';
import { AppIcon } from '@/components/app-icon';
import { FeaturedEventCard } from '@/components/event-card';
import { FeaturedNewsCard } from '@/components/team-news-card';
import type { HomeItem } from '@/domain/types';
import { palette } from '@/theme/tokens';

const cardGap = 8;
type SwipeDirection = -1 | 1;

function DeckCard({ event, now, page, preview, width, progress, direction, onPress }: {
  event: HomeItem; now: number; page: number; preview: boolean; onPress?: () => void;
  width: SharedValue<number>; progress: SharedValue<number>; direction: SharedValue<SwipeDirection>;
}) {
  const motion = useAnimatedStyle(() => {
    const distance = width.get();
    return {
      opacity: preview && !distance ? 0 : 1,
      transform: [{ translateX: (progress.get() - page) * direction.get() * (distance + cardGap) }],
    };
  });

  return <Animated.View pointerEvents={preview ? 'none' : 'auto'} aria-hidden={preview}
    accessibilityElementsHidden={preview} importantForAccessibility={preview ? 'no-hide-descendants' : 'auto'}
    style={[styles.card, preview && styles.incomingCard, motion]}>
    {'contact' in event
      ? <FeaturedNewsCard news={event} preview={preview} onPress={onPress} />
      : <FeaturedEventCard event={event} now={now} preview={preview} onPress={onPress} />}
  </Animated.View>;
}

/** Both swipe directions advance in the same order. No like/dislike action is recorded. */
export function EventDeck({ events, now }: { events: HomeItem[]; now: number }) {
  const [index, setIndex] = useState(0);
  const width = useSharedValue(0);
  const progress = useSharedValue(0);
  const direction = useSharedValue<SwipeDirection>(-1);
  const dragging = useSharedValue(false);
  const settling = useSharedValue(false);
  const hasNext = events.length > 1;
  const currentIndex = index % Math.max(events.length, 1);
  const current = events[currentIndex];
  const next = events[(currentIndex + 1) % events.length];
  const showNext = useCallback(() => setIndex(page => page + 1), []);

  useLayoutEffect(() => {
    // Unlock once the centered card is interactive and its successor is mounted.
    settling.set(false);
  }, [index, settling]);

  const animateTo = useCallback((page: number) => {
    'worklet';
    const advancing = page !== index;
    settling.set(true);
    progress.set(withTiming(page, { duration: advancing ? 220 : 160, easing: Easing.out(Easing.cubic) }, finished => {
      if (finished && advancing) scheduleOnRN(showNext);
      else settling.set(false);
    }));
  }, [index, progress, settling, showNext]);

  const advance = useCallback((swipeDirection: SwipeDirection) => {
    'worklet';
    if (!hasNext || !width.get() || settling.get() || dragging.get()) return;
    direction.set(swipeDirection);
    animateTo(index + 1);
  }, [animateTo, direction, dragging, hasNext, index, settling, width]);

  const gesture = useMemo(() => Gesture.Pan()
    .enabled(hasNext)
    .activeOffsetX([-12, 12])
    .failOffsetY([-12, 12])
    .maxPointers(1)
    .onStart(() => {
      if (!settling.get() && width.get()) dragging.set(true);
    })
    .onUpdate(({ translationX }) => {
      if (!dragging.get()) return;
      direction.set(translationX < 0 ? -1 : 1);
      progress.set(index + Math.min(1, Math.abs(translationX) / (width.get() + cardGap)));
    })
    .onEnd(({ translationX, velocityX }, success) => {
      if (!dragging.get()) return;
      dragging.set(false);
      const distance = Math.abs(translationX);
      const flick = distance > 20 && Math.sign(velocityX) === Math.sign(translationX) && Math.abs(velocityX) > 600;
      if (success && (distance > Math.min(width.get() * 0.24, 90) || flick)) advance(translationX < 0 ? -1 : 1);
      else animateTo(index);
    }), [advance, animateTo, direction, dragging, hasNext, index, progress, settling, width]);

  if (!current) return null;

  return <View style={styles.section}>
    <View style={styles.heading}>
      <Text accessibilityRole="header" style={styles.title}>다가오는 만남</Text>
      {hasNext && <View style={styles.controls}>
        <Text accessibilityLiveRegion="polite" style={styles.counterText}>{currentIndex + 1} / {events.length}</Text>
        <Pressable accessibilityRole="button" accessibilityLabel="다음 소식" onPress={() => scheduleOnUI(advance, -1)} style={({ pressed }) => [styles.directionButton, pressed && styles.pressed]}><AppIcon name="chevron-right" size={16} /></Pressable>
      </View>}
    </View>
    <GestureDetector gesture={gesture} touchAction="pan-y" userSelect="none">
      <View style={styles.viewport} onLayout={event => width.set(event.nativeEvent.layout.width)}>
        <DeckCard key={index} event={current} now={now} page={index} preview={false} width={width} progress={progress} direction={direction}
          onPress={() => {
            if (dragging.get() || settling.get()) return;
            router.push({ pathname: 'contact' in current ? '/news/[id]' : '/events/[id]', params: { id: current.id } });
          }} />
        {hasNext && <DeckCard key={index + 1} event={next} now={now} page={index + 1} preview width={width} progress={progress} direction={direction} />}
      </View>
    </GestureDetector>
  </View>;
}

const styles = StyleSheet.create({
  section: { gap: 8 },
  heading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  title: { flexShrink: 1, color: palette.ink, fontSize: 21, lineHeight: 29, fontWeight: '800', letterSpacing: -0.6 },
  counterText: { color: palette.muted, fontSize: 12, lineHeight: 19, fontWeight: '600', fontVariant: ['tabular-nums'] },
  viewport: { borderRadius: 22, overflow: 'hidden' },
  card: { width: '100%' },
  // A taller incoming card must not push the current card or the feed down.
  incomingCard: { position: 'absolute', top: 0, start: 0 },
  controls: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  directionButton: { width: 44, height: 44, borderRadius: 22, backgroundColor: palette.sageLight, borderWidth: 1, borderColor: palette.border, alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.65 },
});
