import { Platform, Pressable, StyleSheet, View } from 'react-native';
import { AppIcon } from '@/components/app-icon';
import { AppText as Text } from '@/components/app-text';
import { palette } from '@/theme/tokens';

const colors = {
  예배: '#7844A2',
  제자: '#254DBA',
  국내선교: '#007B59',
  해외선교: '#007387',
  새가족: '#A44900',
  중보기도: '#A02968',
  재정: '#805F08',
  셀: '#526B16',
  '믿음의 모험': '#BA3B29',
  봉사: '#6250B5',
  미디어: '#44647D',
};

export function eventHashtagColor(tag: string) {
  return Object.hasOwn(colors, tag) ? colors[tag as keyof typeof colors] : undefined;
}

export function EventHashtags({ tags }: { tags: readonly string[] | undefined }) {
  if (!tags?.length) return null;
  return <View style={styles.tags}>
    {tags.map(tag => {
      const color = eventHashtagColor(tag);
      return color && <Text key={tag} style={[styles.tag, { color, backgroundColor: color + '15' }]}>#{tag}</Text>;
    })}
  </View>;
}

/**
 * Filter chip that carries its team colour (Etsy-style colour swatch chip): a colour dot and tint
 * when idle, filled with the colour and a check when selected, so each team reads at a glance.
 */
export function HashtagChip({ tag, count, selected, onPress }: { tag: string; count?: number; selected: boolean; onPress: () => void }) {
  const color = eventHashtagColor(tag) ?? palette.forest;
  return <Pressable accessibilityRole="button" accessibilityLabel={`#${tag}${count !== undefined ? `, ${count}개` : ''}`}
    accessibilityState={{ selected }} aria-pressed={Platform.OS === 'web' ? selected : undefined} onPress={onPress}
    style={({ pressed }) => [styles.chip, { backgroundColor: selected ? color : color + '14', borderColor: selected ? color : color + '33' }, count === 0 && !selected && styles.empty, pressed && styles.pressed]}>
    {selected ? <AppIcon name="check" size={14} color={palette.white} /> : <View style={[styles.swatch, { backgroundColor: color }]} />}
    <Text style={[styles.chipText, { color: selected ? palette.white : color }]}>#{tag}</Text>
    {count !== undefined && <Text style={[styles.chipCount, { color: selected ? palette.white : color }]}>{count}</Text>}
  </Pressable>;
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, minHeight: 40, paddingHorizontal: 13, borderRadius: 20, borderWidth: 1 },
  pressed: { opacity: 0.75 },
  // A tag with nothing in the current period stays tappable but steps back.
  empty: { opacity: 0.5 },
  swatch: { width: 9, height: 9, borderRadius: 5 },
  chipText: { fontSize: 14, lineHeight: 20, fontWeight: '700' },
  chipCount: { fontSize: 13, lineHeight: 20, fontWeight: '700', opacity: 0.75, fontVariant: ['tabular-nums'] },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1, fontSize: 12, lineHeight: 18, fontWeight: '700' },
});
