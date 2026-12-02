import { Image } from 'expo-image';
import { Modal, Pressable, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { AppIcon } from '@/components/app-icon';
import { AppText as Text } from '@/components/app-text';
import { Badge, Body, Button, common } from '@/components/ui';
import { badgeProgressText, type ActivityBadge, type ActivityBadgeId } from '@/domain/activity-badges';
import { useReducedMotion } from '@/hooks/use-reduced-motion';
import { layout, palette } from '@/theme/tokens';

const artwork = {
  'first-registration': require('../../assets/images/badges/first-registration.png'),
  'first-attendance': require('../../assets/images/badges/first-attendance.png'),
  'three-attendances': require('../../assets/images/badges/three-attendances.png'),
  'five-attendances': require('../../assets/images/badges/five-attendances.png'),
} satisfies Record<ActivityBadgeId, number>;

const koreanDate = new Intl.DateTimeFormat('ko-KR', { dateStyle: 'long', timeZone: 'Asia/Seoul' });

function catalogSummary(badge: ActivityBadge) {
  if (!badge.earned) return badgeProgressText(badge);
  if (badge.id === 'first-registration') return '첫 행사 신청 완료';
  if (badge.id === 'first-attendance') return '첫 행사 출석 확인';
  return badgeProgressText(badge);
}

export function BadgeArtwork({ badge, size }: { badge: ActivityBadge; size: number }) {
  return <View
    accessible={false}
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants"
    style={[styles.artwork, !badge.earned && styles.lockedArtwork, { width: size, height: size, borderRadius: size / 2 }]}
  >
    <Image source={artwork[badge.id]} contentFit="contain" style={[styles.image, !badge.earned && styles.lockedImage]} />
  </View>;
}

export function BadgeProgress({ badge }: { badge: ActivityBadge }) {
  return <View style={common.smallGap}>
    <Text style={styles.progressText}>{badgeProgressText(badge)}</Text>
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={badge.title}
      accessibilityValue={{ min: 0, now: badge.progress, max: badge.target, text: badgeProgressText(badge) }}
      style={styles.track}
    >
      <View style={[styles.fill, { width: `${badge.progress / badge.target * 100}%` }]} />
    </View>
  </View>;
}

export function BadgePreview({ badge, onPress }: { badge: ActivityBadge; onPress: () => void }) {
  return <Pressable
    accessibilityRole="button" accessibilityLabel={`${badge.title}, 획득`} onPress={onPress}
    style={({ pressed }) => [styles.preview, pressed && styles.pressed]}
  >
    <BadgeArtwork badge={badge} size={88} />
    <Text style={styles.name}>{badge.title}</Text>
  </Pressable>;
}

export type BadgeSheetView = { kind: 'catalog' } | { kind: 'detail'; id: ActivityBadgeId; fromCatalog: boolean };

export function ActivityBadgeSheet({ badges, view, onChange, onExplore }: {
  badges: ActivityBadge[];
  view: BadgeSheetView | null;
  onChange: (view: BadgeSheetView | null) => void;
  onExplore: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const compact = width < 360;
  const reducedMotion = useReducedMotion();
  const selected = view?.kind === 'detail' ? badges.find(badge => badge.id === view.id) : undefined;
  const goBack = () => onChange(view?.kind === 'detail' && view.fromCatalog ? { kind: 'catalog' } : null);
  const close = () => onChange(null);
  const explore = () => { close(); onExplore(); };
  const earnedCount = badges.filter(badge => badge.earned).length;

  return <Modal visible={view !== null} transparent animationType={reducedMotion ? 'none' : 'fade'} onRequestClose={goBack} statusBarTranslucent navigationBarTranslucent>
    <View style={[styles.overlay, { paddingTop: insets.top + 24 }]}>
      <Pressable accessibilityElementsHidden importantForAccessibility="no-hide-descendants" accessible={false} tabIndex={-1} style={StyleSheet.absoluteFill} onPress={close} />
      <View accessibilityViewIsModal onAccessibilityEscape={goBack} style={[styles.sheet, !selected && { height: Math.min(680, Math.round(height * 0.78)) }]}>
        <View style={styles.sheetHeader}>
          <View style={common.grow}>
            <Text accessibilityRole="header" style={styles.sheetTitle}>{selected?.title ?? '배지 도감'}</Text>
            {!selected && <Text style={styles.progressText}>{badges.length}개 중 {earnedCount}개 획득</Text>}
          </View>
          <Button label="닫기" compact variant="ghost" onPress={close} />
        </View>
        <ScrollView key={selected?.id ?? 'catalog'} bounces={false} contentContainerStyle={[styles.sheetBody, !selected && styles.catalogBody]}>
          {selected ? <View style={styles.detail}>
            <BadgeArtwork badge={selected} size={110} />
            <Badge label={selected.earned ? '획득' : '미획득'} tone={selected.earned ? 'green' : 'muted'} />
            <Body>{selected.condition}</Body>
            {selected.earned
              ? selected.earnedAt && <Body muted>획득일 {koreanDate.format(new Date(selected.earnedAt))}</Body>
              : <BadgeProgress badge={selected} />}
          </View> : badges.map(badge => <Pressable
            key={badge.id}
            accessibilityRole="button"
            accessibilityLabel={`${badge.title}, ${badge.earned ? '획득' : `미획득, ${badgeProgressText(badge)}`}`}
            onPress={() => onChange({ kind: 'detail', id: badge.id, fromCatalog: true })}
            style={({ pressed }) => [styles.catalogRow, pressed && styles.pressed]}
          >
            <BadgeArtwork badge={badge} size={compact ? 48 : 56} />
            <View style={common.grow}>
              <Text style={styles.name}>{badge.title}</Text>
              <Text style={styles.progressText}>{catalogSummary(badge)}</Text>
            </View>
            <View style={styles.rowTrailing}>
              <AppIcon name={badge.earned ? 'check' : 'lock'} size={15} color={badge.earned ? palette.forest : palette.muted} />
              <Badge label={badge.earned ? '획득' : '미획득'} tone={badge.earned ? 'green' : 'muted'} />
              {!compact && <AppIcon name="chevron-right" size={15} color={palette.muted} />}
            </View>
          </Pressable>)}
        </ScrollView>
        <View style={[styles.sheetFooter, { paddingBottom: Math.max(insets.bottom, 16) }]}>
          {(!selected || !selected.earned) && <Button label="행사 둘러보기" onPress={explore} />}
          {view?.kind === 'detail' && view.fromCatalog && <Button label="도감으로 돌아가기" variant="ghost" onPress={goBack} />}
        </View>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  artwork: { alignItems: 'center', justifyContent: 'center', backgroundColor: palette.forestLight, overflow: 'hidden' },
  lockedArtwork: { backgroundColor: palette.stone },
  image: { width: '88%', height: '88%' },
  lockedImage: { opacity: 0.58 },
  preview: { flex: 1, alignItems: 'center', paddingVertical: 6, gap: 8, minHeight: 44 },
  name: { fontSize: 16, fontWeight: '700', color: palette.ink },
  progressText: { color: palette.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
  track: { height: 7, borderRadius: 4, backgroundColor: palette.border, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, backgroundColor: palette.forest },
  pressed: { opacity: 0.72 },
  overlay: { flex: 1, justifyContent: 'flex-end', alignItems: 'center', backgroundColor: 'rgba(12, 22, 16, 0.52)' },
  sheet: { width: '100%', maxWidth: layout.maxWidth, maxHeight: '100%', flexShrink: 1, borderTopStartRadius: 28, borderTopEndRadius: 28, backgroundColor: palette.surface, overflow: 'hidden' },
  sheetHeader: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: layout.gutter, paddingTop: 22, paddingBottom: 12 },
  sheetTitle: { fontSize: 26, fontWeight: '800', color: palette.ink, marginBottom: 4 },
  sheetBody: { paddingHorizontal: layout.gutter },
  catalogBody: { flexGrow: 1 },
  catalogRow: { flexGrow: 1, flexDirection: 'row', flexWrap: 'wrap', alignContent: 'center', alignItems: 'center', gap: 10, minHeight: 72, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: palette.border },
  rowTrailing: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  detail: { gap: 14, paddingVertical: 12 },
  sheetFooter: { gap: 8, paddingTop: 14, paddingHorizontal: layout.gutter },
});
