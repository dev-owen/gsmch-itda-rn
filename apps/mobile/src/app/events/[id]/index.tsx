import { EventHashtags, eventHashtagColor } from '@/components/event-hashtags';
import { AppText as Text } from '@/components/app-text';
import { useCallback, useMemo, useState } from 'react';
import { Image } from 'expo-image';
import { Platform, StyleSheet, View } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { AnnouncementLinks, announcementLinkLabel, openAnnouncementLink, safeAnnouncementLinks } from '@/components/announcement-links';
import { recordActivity } from '@/services/activity-progress';
import { api } from '@/services/api';
import { eventsCache } from '@/services/public-content';
import { authClient } from '@/services/auth';
import { API_ORIGIN } from '@/services/config';
import { useSession } from '@/services/session';
import { useAction, useResource } from '@/hooks/use-resource';
import { useNow } from '@/hooks/use-now';
import { AppIcon, type IconName } from '@/components/app-icon';
import { categoryLabel, eventStatus, formatEventRange } from '@/components/event-card';
import { Badge, Body, Button, Card, ErrorState, LoadingState, Notice, Row, Screen, Section } from '@/components/ui';
import { palette } from '@/theme/tokens';

export default function EventDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const action = useAction();
  const now = useNow();
  const scope = `${user?.id || 'public'}:${user?.isMemberVerified}:${user?.role}:${user?.status}`;
  const cache = useMemo(() => eventsCache.detail(id), [id]);
  const resource = useResource(useCallback(() => api.getEvent(id), [id]), scope, cache);
  const { data: event, reload } = resource;
  useFocusEffect(useCallback(() => { void reload(); }, [reload]));
  const eventId = event && !resource.error && !event.isDemo ? event.id : undefined;
  useFocusEffect(useCallback(() => {
    if (eventId) recordActivity({ kind: 'news' });
  }, [eventId]));
  if (resource.loading && !resource.data) return <Screen back><LoadingState label="행사 정보를 불러오고 있어요" /></Screen>;
  if (resource.error || !event) return <Screen title="행사 안내" back><ErrorState message={resource.error || '행사를 찾을 수 없습니다.'} onRetry={() => void resource.reload()} /></Screen>;
  const status = eventStatus(event, now);
  const [primaryLink, ...otherLinks] = safeAnnouncementLinks(event.externalLinks);
  const loginReturn = () => router.push({ pathname: '/auth/sign-in', params: { returnTo: `/events/${id}` } });
  // One clear next step, always within thumb reach instead of at the end of a long notice.
  const closed = status.tone === 'red' || status.label === '종료된 행사';
  const loginCta = !closed && !primaryLink && !event.retreatSlug && !user;
  const cta = closed ? null
    : primaryLink ? { label: primaryLink.label, icon: 'arrow-up-right' as const, onPress: () => void action.run(() => openAnnouncementLink(primaryLink.url)) }
    : event.retreatSlug ? { label: '느동수 안내 보기', icon: 'arrow-right' as const, onPress: () => router.push('/dongsu') }
    : loginCta ? { label: '로그인하고 참여 안내 보기', icon: 'arrow-right' as const, onPress: loginReturn }
    : null;
  const footer = cta ? <View style={styles.actionBar}>
    <View style={styles.actionCopy}>
      <Text numberOfLines={1} style={styles.actionTitle}>{event.title}</Text>
      <Text numberOfLines={1} style={styles.actionCaption}>{formatEventRange(event)}</Text>
    </View>
    <View style={styles.actionButton}><Button label={cta.label} icon={cta.icon} compact disabled={action.busy} onPress={cta.onPress} /></View>
  </View> : undefined;
  return <Screen back eyebrow={categoryLabel(event.category)} title={event.title} showingSaved={resource.showingSaved} refreshing={resource.loading} onRefresh={() => void reload()} footer={footer}>
    {(event.isDemo || status.label !== '일정 안내' || !!event.hashtags?.length) && <Row>{event.isDemo && <Badge label="가상 행사" tone="gold" />}{status.label !== '일정 안내' && <Badge label={status.label} tone={status.tone} />}<EventHashtags tags={event.hashtags} /></Row>}
    <Card style={styles.facts}>
      <FactRow icon="clock" label="일정" value={formatEventRange(event)} accent={eventHashtagColor(event.hashtags?.[0] ?? '')} />
      <View style={styles.factDivider} />
      <FactRow icon="map-pin" label="장소" value={event.location || '추후 안내'} />
      {!!event.target && <><View style={styles.factDivider} /><FactRow icon="users" label="대상" value={event.target} /></>}
    </Card>
    {event.photoPath && <EventPhoto key={`${scope}:${event.photoPath}`} path={event.photoPath} title={event.title} membersOnly={event.visibility === 'members'} />}
    <Section title="행사 안내"><Body>{event.description || '자세한 안내를 준비하고 있습니다.'}</Body></Section>
    <AnnouncementLinks links={otherLinks} />
    {user ? event.memberDetails ? <Section title="참여 안내"><Card><Body>{event.memberDetails}</Body></Card></Section> : null
      : !loginCta && <Card><Text style={styles.lockTitle}>조금 더 자세한 안내</Text><Body muted>로그인하면 참여에 필요한 추가 안내를 확인할 수 있어요.</Body><Button label="로그인하고 확인하기" variant="secondary" onPress={loginReturn} /></Card>}
    {event.sourceUrl && <Button label={announcementLinkLabel('주보 원문 보기', event.sourceUrl)} icon="arrow-up-right" variant="ghost" disabled={action.busy}
      onPress={() => void action.run(() => openAnnouncementLink(event.sourceUrl!))} />}
    {event.retreatSlug && primaryLink && <Button label="느동수 안내 보기" variant="secondary" onPress={() => router.push('/dongsu')} />}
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
  return <Image source={source.data} accessible accessibilityLabel={`${title} 안내 이미지`} contentFit="contain" cachePolicy={membersOnly ? 'none' : 'memory-disk'}
    style={[styles.photo, { aspectRatio }]} onError={() => setFailed(true)}
    onLoad={({ source: { width, height } }) => { if (width > 0 && height > 0) setAspectRatio(Math.max(0.55, width / height)); }} />;
}

function FactRow({ label, icon, value, accent }: { label: string; icon: IconName; value: string; accent?: string }) {
  return <View style={styles.fact} accessible accessibilityLabel={`${label}, ${value}`}>
    <View style={[styles.factIcon, accent && { backgroundColor: accent + '14' }]}><AppIcon name={icon} size={18} color={accent} /></View>
    <View style={styles.factCopy}>
      <Text style={styles.factLabel}>{label}</Text>
      <Text style={styles.factValue}>{value}</Text>
    </View>
  </View>;
}

const styles = StyleSheet.create({
  facts: { paddingVertical: 6, gap: 0 },
  fact: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 10 },
  factIcon: { width: 38, height: 38, borderRadius: 12, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.sageLight },
  factCopy: { flex: 1, minWidth: 0 },
  factLabel: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  factValue: { color: palette.ink, fontSize: 15, lineHeight: 22, fontWeight: '700' },
  factDivider: { height: 1, backgroundColor: palette.border, marginLeft: 50 },
  actionBar: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  actionCopy: { flex: 1, minWidth: 0 },
  actionTitle: { color: palette.ink, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  actionCaption: { color: palette.muted, fontSize: 12, lineHeight: 18 },
  actionButton: { flexShrink: 1, maxWidth: '62%' },
  photo: { width: '100%', borderRadius: 16, backgroundColor: palette.stone },
  lockTitle: { color: palette.forest, fontSize: 17, fontWeight: '700' },
});
