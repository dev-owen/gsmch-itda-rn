import { StyleSheet, View } from 'react-native';
import { AppText as Text } from '@/components/app-text';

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

const styles = StyleSheet.create({
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: 4 },
  tag: { borderRadius: 8, paddingHorizontal: 6, paddingVertical: 1, fontSize: 12, lineHeight: 18, fontWeight: '700' },
});
