import { AppText as Text, AppTextInput as TextInput } from '@/components/app-text';
import { useState, type ReactNode, type Ref } from 'react';
import { ActivityIndicator, KeyboardAvoidingView, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, View, type ScrollViewInstance, type StyleProp, type TextInputProps, type ViewStyle } from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';
import { router } from 'expo-router';

import { elevation, layout, palette } from '@/theme/tokens';
import { AppIcon, type IconName } from '@/components/app-icon';
import { BrandLoading } from '@/components/launch-screen';
import { GreenGradient } from '@/components/green-gradient';

export function Screen({ children, title, eyebrow, subtitle, back = false, right, refreshing, onRefresh, scrollRef, footer, progress, showingSaved }: {
  children: ReactNode; title?: string; eyebrow?: string; subtitle?: string; showingSaved?: boolean;
  back?: boolean; right?: ReactNode; refreshing?: boolean; onRefresh?: () => void;
  scrollRef?: Ref<ScrollViewInstance>; footer?: ReactNode; progress?: { step: number; total: number };
}) {
  const insets = useSafeAreaInsets();
  const bottomSpace = footer ? 24 : (back ? 36 : 104) + insets.bottom;
  return <SafeAreaView edges={['top', 'left', 'right']} style={styles.safe}>
    <KeyboardAvoidingView style={styles.flex} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScrollView ref={scrollRef} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={Platform.OS !== 'web'} contentContainerStyle={[styles.scroll, { paddingBottom: bottomSpace }]}
        refreshControl={onRefresh ? <RefreshControl refreshing={!!refreshing} onRefresh={onRefresh} tintColor={palette.forest} /> : undefined}>
        <View style={styles.content}>
          {back && <View style={styles.backRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="이전 화면" onPress={() => router.canGoBack() ? router.back() : router.replace('/events')} style={({ pressed }) => [styles.back, pressed && styles.pressed]}><AppIcon name="chevron-left" size={18} /></Pressable>
            {progress && <View style={styles.progressRow} accessibilityRole="progressbar" accessibilityLabel="신청 단계" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.step}>
              <View style={styles.progressTrack}><View style={[styles.progressFill, { width: `${progress.step * 100 / progress.total}%` }]}><GreenGradient /></View></View>
              <Text style={styles.progressText}>{progress.step} / {progress.total}</Text>
            </View>}
          </View>}
          {(title || eyebrow) && <View style={styles.header}>
            <View style={styles.flex}>
              {eyebrow && <Text style={styles.eyebrow}>{eyebrow}</Text>}
              {title && <Text accessibilityRole="header" style={styles.title}>{title}</Text>}
              {subtitle && <Text style={styles.subtitle}>{subtitle}</Text>}
            </View>{right}
          </View>}
          {showingSaved && <Notice>마지막으로 저장한 내용을 보고 있어요.</Notice>}
          {children}
        </View>
      </ScrollView>
      {footer && <View style={[styles.footer, { paddingBottom: insets.bottom }]}><View style={[styles.footerContent, { paddingBottom: 12 }]}>{footer}</View></View>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

export function Body({ children, muted = false, style }: { children: ReactNode; muted?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={style}><Text style={[styles.body, muted && styles.muted]}>{children}</Text></View>;
}
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) { return <View style={[styles.card, style]}>{children}</View>; }
export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return <View style={styles.section}><View style={styles.sectionHeading}><Text accessibilityRole="header" style={styles.sectionTitle}>{title}</Text>{right}</View>{children}</View>;
}
export function Button({ label, onPress, variant = 'primary', busy = false, disabled = false, compact = false, icon }: {
  label: string; onPress: () => void; variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'kakao'; busy?: boolean; disabled?: boolean; compact?: boolean; icon?: IconName;
}) {
  const subdued = variant === 'secondary' || variant === 'ghost' || variant === 'kakao';
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: disabled || busy, busy }} disabled={disabled || busy} onPress={onPress}
    style={({ pressed }) => [styles.button, styles[variant], compact && styles.compactButton, (disabled || busy) && styles.disabled, pressed && styles.pressed]}>
    {busy && <ActivityIndicator color={subdued ? palette.forest : palette.white} size="small" />}
    <Text style={[styles.buttonText, subdued && styles.darkButtonText]}>{busy ? '처리 중…' : label}</Text>
    {!busy && (icon || variant === 'primary') && <AppIcon name={icon || 'arrow-right'} size={17} color={subdued ? palette.forest : palette.white} />}
  </Pressable>;
}
export function Chip({ label, selected, onPress, count, accessibilityLabel }: { label: string; selected?: boolean; onPress: () => void; count?: number; accessibilityLabel?: string }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel} accessibilityState={{ selected: !!selected }} aria-pressed={Platform.OS === 'web' ? !!selected : undefined} onPress={onPress} style={({ pressed }) => [styles.chip, selected && styles.chipSelected, pressed && styles.pressed]}>
    <Text style={[styles.chipText, selected && styles.chipTextSelected]}>{label}{count !== undefined && <Text style={[styles.chipCount, selected && styles.chipTextSelected]}> {count}</Text>}</Text>
  </Pressable>;
}
export function Badge({ label, tone = 'green' }: { label: string; tone?: 'green' | 'gold' | 'red' | 'muted' }) {
  return <View style={[styles.badge, { backgroundColor: tone === 'red' ? palette.dangerLight : tone === 'gold' ? palette.goldLight : tone === 'muted' ? palette.background : palette.forestLight }]}><Text style={[styles.badgeText, { color: tone === 'red' ? palette.danger : tone === 'gold' ? palette.gold : tone === 'muted' ? palette.muted : palette.forest }]}>{label}</Text></View>;
}
export function Field({ label, help, onFocus, onBlur, ...props }: TextInputProps & { label: string; help?: string }) {
  const [focused, setFocused] = useState(false);
  return <View style={styles.fieldWrap}><View style={styles.fieldLabel}><Text style={[styles.label, focused && styles.focusedLabel]}>{label}</Text>{props.editable === false && <AppIcon name="lock" size={14} color={palette.muted} />}</View><TextInput accessibilityLabel={label} placeholderTextColor={palette.placeholder} {...props} onFocus={event => { setFocused(true); onFocus?.(event); }} onBlur={event => { setFocused(false); onBlur?.(event); }} style={[styles.input, focused && styles.focusedInput, props.multiline && styles.multiline, props.editable === false && styles.lockedInput, props.style]} />{help && <Text style={styles.help}>{help}</Text>}</View>;
}
export function Notice({ children, danger = false }: { children: ReactNode; danger?: boolean }) { return <View accessibilityRole={danger ? 'alert' : undefined} style={[styles.notice, danger && styles.dangerNotice]}><View style={[styles.noticeDot, danger && { backgroundColor: palette.danger }]} /><Text style={[styles.noticeText, danger && { color: palette.danger }]}>{children}</Text></View>; }
export function LoadingState({ label = '잠시만 기다려 주세요' }: { label?: string }) { return <BrandLoading label={label} />; }
export function EmptyState({ title, description, action }: { title: string; description: string; action?: ReactNode }) { return <Card style={styles.state}><View style={styles.stateMark}><AppIcon name="calendar" size={27} /></View><Text style={styles.stateTitle}>{title}</Text><Text style={styles.stateText}>{description}</Text>{action}</Card>; }
export function ErrorState({ message, onRetry, retrying }: { message: string; onRetry?: () => void; retrying?: boolean }) { return <Card><Notice danger>{message}</Notice>{onRetry && <Button label="다시 불러오기" variant="secondary" onPress={onRetry} busy={retrying} />}</Card>; }
export function Row({ children, between = false, style }: { children: ReactNode; between?: boolean; style?: StyleProp<ViewStyle> }) { return <View style={[styles.row, between && { justifyContent: 'space-between' }, style]}>{children}</View>; }
export function DetailRow({ label, value }: { label: string; value?: string | null }) { return <View style={styles.detailRow}><Text style={styles.detailLabel}>{label}</Text><Text style={styles.detailValue}>{value || '추후 안내'}</Text></View>; }
/** Grouped settings-style rows (Meetup profile/settings pattern). */
export function ListGroup({ children, title }: { children: ReactNode; title?: string }) {
  return <View style={styles.listGroup}>{title && <Text accessibilityRole="header" style={styles.listTitle}>{title}</Text>}<View style={styles.listCard}>{children}</View></View>;
}
export function ListRow({ label, description, icon, onPress, danger = false, disabled = false, trailing, last = false }: {
  label: string; description?: string; icon?: IconName; onPress: () => void; danger?: boolean; disabled?: boolean; trailing?: ReactNode; last?: boolean;
}) {
  return <Pressable accessibilityRole="button" accessibilityLabel={description ? `${label}, ${description}` : label} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.listRow, !last && styles.listRowBorder, disabled && styles.disabled, pressed && styles.listPressed]}>
    {icon && <View style={[styles.listIcon, danger && { backgroundColor: palette.dangerLight }]}><AppIcon name={icon} size={18} color={danger ? palette.danger : palette.forest} /></View>}
    <View style={styles.listCopy}>
      <Text style={[styles.listLabel, danger && { color: palette.danger }]}>{label}</Text>
      {description && <Text style={styles.listDescription}>{description}</Text>}
    </View>
    {trailing ?? (!danger && <AppIcon name="chevron-right" size={15} color={palette.muted} />)}
  </Pressable>;
}
export function Divider() { return <View style={styles.divider} />; }
export const common = StyleSheet.create({ gap: { gap: 14 }, smallGap: { gap: 8 }, grow: { flex: 1, minWidth: 0 }, title: { fontSize: 20, lineHeight: 30, fontWeight: '700', color: palette.ink, letterSpacing: -0.5 }, caption: { fontSize: 12, lineHeight: 19, color: palette.muted }, rowWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 }, largeValue: { fontSize: 32, lineHeight: 43, fontWeight: '700', color: palette.forest } });

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: palette.background }, flex: { flex: 1 },
  scroll: { flexGrow: 1 }, content: { width: '100%', maxWidth: layout.maxWidth, alignSelf: 'center', paddingHorizontal: layout.gutter, paddingTop: 16, gap: 20 },
  footer: { paddingHorizontal: 12, backgroundColor: 'transparent' },
  footerContent: { width: '100%', maxWidth: layout.maxWidth - 24, alignSelf: 'center', marginBottom: 8, paddingTop: 12, paddingHorizontal: 14, gap: 8, borderRadius: 26, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, ...elevation.floating },
  backRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  progressRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10 },
  progressTrack: { flex: 1, height: 8, borderRadius: 4, backgroundColor: palette.stone, overflow: 'hidden' },
  progressFill: { height: '100%', borderRadius: 4, overflow: 'hidden', backgroundColor: palette.primary },
  progressText: { color: palette.muted, fontSize: 12, lineHeight: 18, fontVariant: ['tabular-nums'] },
  header: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingBottom: 0 }, eyebrow: { fontSize: 12, lineHeight: 19, letterSpacing: 1.1, color: palette.muted, fontWeight: '600', marginBottom: 9 },
  title: { fontSize: 30, lineHeight: 39, letterSpacing: -1, color: palette.ink, fontWeight: '800' }, subtitle: { fontSize: 15, lineHeight: 24, color: palette.muted, marginTop: 6 }, back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface },
  body: { fontSize: 16, lineHeight: 27, color: palette.ink }, muted: { color: palette.muted }, card: { padding: 20, borderRadius: layout.radius, borderColor: palette.border, borderWidth: 1, backgroundColor: palette.surface, gap: 16, ...elevation.card }, section: { gap: 14 }, sectionHeading: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 10 }, sectionTitle: { color: palette.ink, fontWeight: '700', fontSize: 20, lineHeight: 30, letterSpacing: -0.5 },
  button: { minHeight: 52, paddingHorizontal: 22, paddingVertical: 14, borderRadius: 32, overflow: 'hidden', alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 10 }, primary: { backgroundColor: palette.forestDark }, secondary: { backgroundColor: palette.sage }, ghost: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border }, danger: { backgroundColor: palette.danger }, kakao: { backgroundColor: palette.kakao }, compactButton: { minHeight: 44, paddingVertical: 10, paddingHorizontal: 17 }, disabled: { opacity: 0.46 }, pressed: { opacity: 0.75 }, buttonText: { fontSize: 15, lineHeight: 24, fontWeight: '700', color: palette.white, flexShrink: 1, textAlign: 'center' }, darkButtonText: { color: palette.forestDark },
  chip: { minHeight: 40, paddingHorizontal: 15, paddingVertical: 8, borderRadius: 20, backgroundColor: palette.stone, borderWidth: 1, borderColor: palette.stone, justifyContent: 'center' }, chipSelected: { backgroundColor: palette.forestDark, borderColor: palette.forestDark }, chipText: { color: palette.ink, fontWeight: '600', fontSize: 14, lineHeight: 20 }, chipTextSelected: { color: palette.white }, chipCount: { color: palette.muted, fontWeight: '700' }, badge: { alignSelf: 'flex-start', borderRadius: 20, paddingVertical: 5, paddingHorizontal: 10 }, badgeText: { fontSize: 12, lineHeight: 18, fontWeight: '700' },
  fieldWrap: { gap: 9 }, fieldLabel: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 }, label: { color: palette.ink, fontSize: 14, lineHeight: 22, fontWeight: '600' }, input: { borderWidth: 1, borderColor: palette.border, borderRadius: 16, paddingHorizontal: 17, paddingVertical: 15, backgroundColor: palette.surface, fontSize: 16, lineHeight: 24, color: palette.ink, minHeight: 56 }, focusedLabel: { color: palette.forest }, focusedInput: { borderColor: palette.forest, backgroundColor: palette.white }, lockedInput: { backgroundColor: palette.sageLight, color: palette.muted, borderColor: palette.border }, multiline: { minHeight: 124, textAlignVertical: 'top' }, help: { fontSize: 12, lineHeight: 20, color: palette.muted }, notice: { padding: 15, backgroundColor: palette.sageLight, borderRadius: 17, flexDirection: 'row', gap: 10, alignItems: 'flex-start' }, noticeDot: { width: 5, height: 5, borderRadius: 3, backgroundColor: palette.forest, marginTop: 8 }, dangerNotice: { backgroundColor: palette.dangerLight }, noticeText: { flex: 1, color: palette.forest, fontSize: 14, lineHeight: 23 },
  listGroup: { gap: 8 }, listTitle: { color: palette.muted, fontSize: 13, lineHeight: 20, fontWeight: '700', paddingHorizontal: 4 },
  listCard: { borderRadius: layout.radius, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, overflow: 'hidden', ...elevation.card },
  listRow: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingHorizontal: 16, paddingVertical: 11 },
  listRowBorder: { borderBottomWidth: 1, borderBottomColor: palette.border }, listPressed: { backgroundColor: palette.sageLight },
  listIcon: { width: 34, height: 34, borderRadius: 11, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.sageLight },
  listCopy: { flex: 1, minWidth: 0, gap: 1 }, listLabel: { color: palette.ink, fontSize: 15, lineHeight: 22, fontWeight: '600' }, listDescription: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  state: { paddingVertical: 36, alignItems: 'center', gap: 16 }, stateMark: { width: 64, height: 64, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.sageLight, marginBottom: 3 }, stateTitle: { fontSize: 20, lineHeight: 30, fontWeight: '700', textAlign: 'center', color: palette.ink }, stateText: { color: palette.muted, fontSize: 15, lineHeight: 25, textAlign: 'center' }, row: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 10 }, detailRow: { flexDirection: 'row', gap: 15, paddingVertical: 8 }, detailLabel: { width: 68, color: palette.muted, fontSize: 13, lineHeight: 24 }, detailValue: { flex: 1, fontWeight: '500', color: palette.ink, fontSize: 15, lineHeight: 24 }, divider: { height: 1, backgroundColor: palette.border, marginVertical: 4 },
});
