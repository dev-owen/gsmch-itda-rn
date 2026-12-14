import { Image, type ImageProps } from 'expo-image';
import { router } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppIcon } from '@/components/app-icon';
import { AppText as Text } from '@/components/app-text';
import { formatDate } from '@/components/event-card';
import type { TeamNews } from '@/domain/types';
import { API_ORIGIN } from '@/services/config';
import { elevation, palette } from '@/theme/tokens';

export function formatNewsPeriod(news: TeamNews) {
  if (!news.startsAt) return null;
  const start = formatDate(news.startsAt, true);
  return !news.endsAt || news.endsAt === news.startsAt ? start : `${start} ~ ${formatDate(news.endsAt, true)}`;
}

export function NewsImage({ path, title, style }: { path: string; title: string; style: ImageProps['style'] }) {
  return <Image source={{ uri: API_ORIGIN + path }} contentFit="contain" accessible accessibilityLabel={title} style={style} />;
}

export function FeaturedNewsCard({ news, preview, onPress }: { news: TeamNews; preview: boolean; onPress?: () => void }) {
  const period = formatNewsPeriod(news);
  return <Pressable disabled={preview} focusable={!preview} accessibilityRole="button"
    accessibilityLabel={[news.category, news.title, period].filter(Boolean).join(', ')} onPress={onPress}
    style={({ pressed }) => [styles.featured, pressed && styles.pressed]}>
    {news.imagePath && <NewsImage path={news.imagePath} title={`${news.title} 이미지`} style={styles.poster} />}
    <View style={styles.featuredCopy}>
      <Text style={styles.category}>{news.category}</Text>
      <Text numberOfLines={2} style={styles.featuredTitle}>{news.title}</Text>
      {period && <Text style={styles.meta}>{period}</Text>}
      {!news.imagePath && <Text numberOfLines={3} style={styles.meta}>{news.description}</Text>}
      <View style={styles.action}><Text style={styles.category}>소식 자세히 보기</Text><AppIcon name="arrow-up-right" size={18} color={palette.forest} /></View>
    </View>
  </Pressable>;
}

export function CompactNewsCard({ news }: { news: TeamNews }) {
  const metadata = [news.category, formatNewsPeriod(news)].filter(Boolean).join(' · ');
  return <Pressable accessibilityRole="button" accessibilityLabel={`${news.title}, ${metadata}`}
    onPress={() => router.push({ pathname: '/news/[id]', params: { id: news.id } })}
    style={({ pressed }) => [styles.compact, pressed && styles.pressed]}>
    {news.imagePath
      ? <NewsImage path={news.imagePath} title={`${news.title} 이미지`} style={styles.thumbnail} />
      : <View style={styles.thumbnail}><AppIcon name="book" size={22} color={palette.forest} /></View>}
    <View style={styles.copy}>
      <Text numberOfLines={2} style={styles.title}>{news.title}</Text>
      <Text numberOfLines={1} style={styles.meta}>{metadata}</Text>
    </View>
    <AppIcon name="chevron-right" size={14} color={palette.muted} />
  </Pressable>;
}

const styles = StyleSheet.create({
  pressed: { opacity: 0.75 },
  featured: { flexGrow: 1, minHeight: 320, borderRadius: 22, backgroundColor: palette.sageLight, overflow: 'hidden', justifyContent: 'center' },
  poster: { width: '100%', height: 215, backgroundColor: palette.sage },
  featuredCopy: { paddingHorizontal: 20, paddingVertical: 16, gap: 6 },
  featuredTitle: { color: palette.forestDark, fontSize: 24, lineHeight: 33, fontWeight: '800' },
  category: { color: palette.forest, fontSize: 13, lineHeight: 20, fontWeight: '700' },
  action: { flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 5 },
  compact: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 84, paddingVertical: 12, paddingHorizontal: 12, borderRadius: 18, borderWidth: 1, borderColor: palette.border, backgroundColor: palette.surface, ...elevation.card },
  thumbnail: { width: 52, height: 60, borderRadius: 12, backgroundColor: palette.sageLight, alignItems: 'center', justifyContent: 'center' },
  copy: { flex: 1, gap: 4 },
  title: { color: palette.ink, fontSize: 16, lineHeight: 25, fontWeight: '700' },
  meta: { color: palette.muted, fontSize: 13, lineHeight: 20 },
});
