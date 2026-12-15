import { useCallback, useMemo } from 'react';
import { Linking, StyleSheet } from 'react-native';
import { useLocalSearchParams } from 'expo-router';
import { NewsImage, formatNewsPeriod } from '@/components/team-news-card';
import { Body, Button, Card, DetailRow, ErrorState, LoadingState, Notice, Screen, Section } from '@/components/ui';
import { useAction, useResource } from '@/hooks/use-resource';
import { api } from '@/services/api';
import { newsCache } from '@/services/public-content';
import { palette } from '@/theme/tokens';

export default function NewsDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const cache = useMemo(() => newsCache.detail(id), [id]);
  const resource = useResource(useCallback(() => api.getNews(id), [id]), '', cache);
  const action = useAction();
  const news = resource.data;
  if (resource.loading && !news) return <Screen back><LoadingState label="소식을 불러오고 있어요" /></Screen>;
  if (!news || resource.error) return <Screen title="팀 소식" back><ErrorState message={resource.error || '소식을 찾을 수 없습니다.'} onRetry={() => void resource.reload()} /></Screen>;
  const period = formatNewsPeriod(news);
  const applicationUrl = news.applicationUrl;

  return <Screen back eyebrow={news.category} title={news.title} showingSaved={resource.showingSaved} refreshing={resource.loading} onRefresh={() => void resource.reload()}>
    {news.imagePath && <NewsImage path={news.imagePath} title={`${news.title} 이미지`} style={styles.image} />}
    <Section title="소식 안내"><Body>{news.description}</Body></Section>
    <Card>
      {period && <DetailRow label="기간" value={period} />}
      <DetailRow label="문의" value={news.contact} />
    </Card>
    {applicationUrl && /^https?:\/\//i.test(applicationUrl) && <Button label="신청 링크 열기" busy={action.busy}
      onPress={() => void action.run(() => Linking.openURL(applicationUrl))} />}
    {action.error && <Notice danger>{action.error}</Notice>}
  </Screen>;
}

const styles = StyleSheet.create({
  image: { width: '100%', height: 330, borderRadius: 20, backgroundColor: palette.sageLight },
});
