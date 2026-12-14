import { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Modal, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityBadgeIcon } from '@/components/activity-badge-icon';
import { AppText as Text } from '@/components/app-text';
import { Button, Card } from '@/components/ui';
import { ministryQuizBadgeName } from '@/domain/ministry-quizzes';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { palette } from '@/theme/tokens';

const confettiColors = ['#669747', '#D4A23C', '#B95C43', '#4591A8', '#A56A99'];
const confettiPieces = Array.from({ length: 20 }, (_, index) => {
  const angle = (index + 0.2) * Math.PI / 10;
  const height = Math.sin(angle);
  return {
    index,
    color: confettiColors[index % confettiColors.length],
    x: Math.cos(angle) * (85 + index % 4 * 11),
    y: height * ((height < 0 ? 53 : 30) + index % 4 * 5),
    width: index % 3 === 0 ? 6 : 5,
    height: index % 3 === 0 ? 6 : 10,
    spin: (index % 2 === 0 ? 1 : -1) * (95 + index % 5 * 35),
  };
});

function BadgeConfetti({ progress }: { progress: Animated.Value }) {
  const opacity = progress.interpolate({ inputRange: [0, 0.14, 0.55, 1], outputRange: [0, 1, 1, 0] });
  const scale = progress.interpolate({ inputRange: [0, 0.28, 1], outputRange: [0.45, 1, 0.75] });
  return <View testID="quiz-celebration-confetti" pointerEvents="none" aria-hidden
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={StyleSheet.absoluteFill}>
    {confettiPieces.map(piece => <Animated.View key={piece.index} style={[styles.piece, {
      width: piece.width,
      height: piece.height,
      marginLeft: -piece.width / 2,
      marginTop: -piece.height / 2,
      borderRadius: piece.width === piece.height ? piece.width / 2 : 1,
      backgroundColor: piece.color,
      opacity,
      transform: [
        { translateX: progress.interpolate({ inputRange: [0, 0.36, 1], outputRange: [0, piece.x * 0.74, piece.x] }) },
        { translateY: progress.interpolate({ inputRange: [0, 0.36, 1], outputRange: [0, piece.y * 0.82, piece.y + 13] }) },
        { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: [`${piece.index * 22}deg`, `${piece.index * 22 + piece.spin}deg`] }) },
        { scale },
      ],
    }]} />)}
  </View>;
}

export function MinistryQuizCelebration({ visible, onClose, onViewBadges }: {
  visible: boolean;
  onClose: () => void;
  onViewBadges: () => void;
}) {
  const reducedMotion = useReducedMotion();
  const [progress] = useState(() => new Animated.Value(1));
  const shown = useRef(false);

  useEffect(() => {
    if (!visible) shown.current = false;
    if (!visible || reducedMotion) progress.setValue(1);
    return () => progress.stopAnimation();
  }, [progress, reducedMotion, visible]);

  function showConfetti() {
    if (!visible || shown.current) return;
    shown.current = true;
    if (reducedMotion) return;
    progress.setValue(0);
    Animated.timing(progress, {
      toValue: 1,
      duration: 950,
      easing: Easing.linear,
      useNativeDriver: Platform.OS !== 'web',
      isInteraction: false,
    }).start();
  }

  return <Modal transparent visible={visible} animationType={reducedMotion ? 'none' : 'fade'}
    aria-label="퀴즈 완주 축하" onShow={showConfetti} onRequestClose={onClose}>
    <SafeAreaView style={styles.backdrop}>
      <ScrollView contentContainerStyle={styles.centered}>
        <Card style={styles.card}>
          <View accessibilityViewIsModal onAccessibilityEscape={onClose} style={styles.content}>
            <View>
              {visible && !reducedMotion && <BadgeConfetti progress={progress} />}
              <ActivityBadgeIcon id="quiz-complete" size={94} />
            </View>
            <View style={styles.copy}>
              <Text accessibilityRole="header" style={styles.title}>축하해요!</Text>
              <Text style={styles.badgeName}>{ministryQuizBadgeName}</Text>
              <Text style={styles.description}>모든 문제를 맞혀 배지를 받았어요.</Text>
            </View>
            <View style={styles.actions}>
              <Button label="내 배지" icon="bookmark" onPress={onViewBadges} />
              <Button label="닫기" variant="ghost" compact onPress={onClose} />
            </View>
          </View>
        </Card>
      </ScrollView>
    </SafeAreaView>
  </Modal>;
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(23, 39, 32, 0.64)' },
  centered: { flexGrow: 1, justifyContent: 'center', alignItems: 'center', padding: 20 },
  card: { width: '100%', maxWidth: 380, borderRadius: 26, padding: 24 },
  content: { alignItems: 'center', gap: 18 },
  piece: { position: 'absolute', top: '50%', left: '50%' },
  copy: { gap: 4, alignItems: 'center' },
  title: { color: palette.ink, fontSize: 27, lineHeight: 35, fontWeight: '800', textAlign: 'center' },
  badgeName: { color: palette.forestDark, fontSize: 19, lineHeight: 27, fontWeight: '700', textAlign: 'center' },
  description: { color: palette.muted, fontSize: 14, lineHeight: 22, textAlign: 'center' },
  actions: { alignSelf: 'stretch', gap: 8 },
});
