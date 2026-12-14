import { EventHashtags, eventHashtagColor } from '@/components/event-hashtags';
import { AppText as Text } from '@/components/app-text';
import { useCallback, useState } from 'react';
import { Image } from 'expo-image';
import { Platform, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AnnouncementLinks, announcementLinkLabel, openAnnouncementLink } from '@/components/announcement-links';
import { recordActivity } from '@/services/activity-progress';
import { api } from '@/services/api';
import { authClient } from '@/services/auth';
import { API_ORIGIN } from '@/services/config';
import { useSession } from '@/services/session';
import { useAction, useResource } from '@/hooks/use-resource';
import { useNow } from '@/hooks/use-now';
import { AppIcon, type IconName } from '@/components/app-icon';
import { categoryLabel, eventStatus, formatEventRange } from '@/components/event-card';
import { Badge, Body, Button, Card, DetailRow, ErrorState, LoadingState, Notice, Row, Screen, Section } from '@/components/ui';
import { palette } from '@/theme/tokens';

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const action = useAction();
  const now = useNow();
  const scope = `${user?.id || 'public'}:${user?.isMemberVerified}:${user?.role}:${user?.status}`;
  const resource = useResource(useCallback(() => api.getEvent(id), [id]), scope);
  const { data: event, reload } = resource;
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const eventId = event && !resource.error && !event.isDemo ? event.id : undefined;
  useFocusEffect(useCallback(() => {
    if (eventId) recordActivity({ kind: 'news' });
  }, [eventId]));
  if (resource.loading && !resource.data) return <Screen back><LoadingState label="행사 정보를 불러오고 있어요" /></Screen>;
  if (resource.error || !event) return <Screen title="행사 안내" back><ErrorState message={resource.error || '행사를 찾을 수 없습니다.'} onRetry={() => void resource.reload()} /></Screen>;
  const status = eventStatus(event, now);
  return <Screen back eyebrow={categoryLabel(event.category)} title={event.title} refreshing={resource.loading} onRefresh={() => void reload()}>
    <Row>{event.isDemo && <Badge label="가상 행사" tone="gold" />}<Badge label={status.label} tone={status.tone} /></Row>
    <EventHashtags tags={event.hashtags} />
    <View style={styles.summary}>
      <SummaryTile label="일정" icon="calendar" value={formatEventRange(event)} accent={eventHashtagColor(event.hashtags?.[0] ?? '')} />
      <SummaryTile label="장소" icon="map-pin" value={event.location || '추후 안내'} />
    </View>
    {!!event.target && <Card style={styles.details}><DetailRow label="대상" value={event.target} /></Card>}
    {event.photoPath && <EventPhoto key={`${scope}:${event.photoPath}`} path={event.photoPath} title={event.title} membersOnly={event.visibility === 'members'} />}
    <Section title="행사 안내"><Body>{event.description || '자세한 안내를 준비하고 있습니다.'}</Body></Section>
    <AnnouncementLinks links={event.externalLinks} />
    {user ? event.memberDetails ? <Section title="참여 안내"><Card><Body>{event.memberDetails}</Body></Card></Section> : null : <Card><Text style={styles.lockTitle}>조금 더 자세한 안내</Text><Body muted>로그인하면 참여에 필요한 추가 안내를 확인할 수 있어요.</Body><Button label="로그인하고 확인하기" variant="secondary" onPress={() => router.push({ pathname: '/auth/sign-in', params: { returnTo: `/events/${id}` } })} /></Card>}
    {event.sourceUrl && <Button label={announcementLinkLabel('주보 원문 보기', event.sourceUrl)} icon="arrow-up-right" variant="ghost" disabled={action.busy}
      onPress={() => void action.run(() => openAnnouncementLink(event.sourceUrl!))} />}
    {event.retreatSlug && <Button label="느동수 홈 보기" variant="secondary" onPress={() => router.push('/dongsu')} />}
    {action.error && <Notice danger>{action.error}</Notice>}
  </Screen>;
}

function EventPhoto({ path, title, membersOnly }: { path: string; title: string; membersOnly: boolean }) {
  const [aspectRatio, setAspectRatio] = useState(4 / 5);
  const [failed, setFailed] = useState(false);
  const source = useResource(useCallback(async () => {
    const cookie = membersOnly && Platform.OS !== 'web' ? await authClient.getCookie() : undefined;
    return { uri: `${API_ORIGIN}${path}`, ...(cookie ? { headers: { Cookie: cookie } } : {}) };
  }, [membersOnly, path]));
  if (failed || source.error) return <Body muted>소식 사진을 불러오지 못했어요.</Body>;
  if (!source.data) return null;
  return <Image source={source.data} accessible accessibilityLabel={`${title} 안내 이미지`} contentFit="contain" cachePolicy="none"
    style={[styles.photo, { aspectRatio }]} onError={() => setFailed(true)}
    onLoad={({ source: { width, height } }) => { if (width > 0 && height > 0) setAspectRatio(Math.max(0.55, width / height)); }} />;
}

function SummaryTile({ label, icon, value, accent }: { label: string; icon: IconName; value: string; accent?: string }) {
  return <View style={[styles.summaryTile, accent && { backgroundColor: accent + '15' }]}>
    <View style={styles.summaryIcon}><AppIcon name={icon} size={19} color={accent} /></View>
    <Text style={styles.summaryLabel}>{label}</Text>
    <Text style={styles.summaryValue}>{value}</Text>
  </View>;
}

const styles = StyleSheet.create({
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  summaryTile: { flexGrow: 1, flexBasis: 122, padding: 14, borderRadius: 18, backgroundColor: palette.sageLight, gap: 6 },
  summaryIcon: { width: 36, height: 36, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.sage },
  summaryLabel: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  summaryValue: { color: palette.forestDark, fontSize: 15, lineHeight: 23, fontWeight: '700' },
  details: { paddingVertical: 10, gap: 0 },
  photo: { width: '100%', borderRadius: 16, backgroundColor: palette.stone },
  lockTitle: { color: palette.forest, fontSize: 17, fontWeight: '700' },
});
