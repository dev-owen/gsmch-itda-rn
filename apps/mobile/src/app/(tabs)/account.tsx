import { useCallback, useMemo, useRef, useState } from 'react';
import { AppState, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { router, useFocusEffect } from 'expo-router';
import { AccessGate } from '@/components/access-gate';
import { ActivityBadgeSheet, BadgeArtwork, BadgePreview, BadgeProgress, type BadgeSheetView } from '@/components/activity-badges';
import { AppIcon } from '@/components/app-icon';
import { AppText as Text } from '@/components/app-text';
import { Badge, Body, Button, Card, Divider, ErrorState, LoadingState, Notice, Row, Screen, Section, common } from '@/components/ui';
import { getActivityBadges } from '@/domain/activity-badges';
import { useResource } from '@/hooks/use-resource';
import { useNewAttendanceBadges } from '@/hooks/use-new-attendance-badges';
import { api } from '@/services/api';
import { useSession } from '@/services/session';
import { palette } from '@/theme/tokens';

export default function AccountScreen() {
  const { user } = useSession();
  return <AccessGate returnTo="/account">{user && <Profile key={user.id} />}</AccessGate>;
}

function ProfileAvatar({ imageUrl }: { imageUrl?: string | null }) {
  const [failed, setFailed] = useState(false);
  return <View style={styles.avatar}>
    {imageUrl && !failed
      ? <Image source={imageUrl} style={styles.avatarImage} contentFit="cover" accessibilityLabel="프로필 사진" onError={() => setFailed(true)} />
      : <AppIcon name="user" size={27} />}
  </View>;
}

const exploreEvents = () => router.navigate('/events');

function Profile() {
  const { user } = useSession();
  const { data, loading, error, reload } = useResource(api.listMyRegistrations, user?.id);
  const [sheet, setSheet] = useState<BadgeSheetView | null>(null);
  const hasFocused = useRef(false);
  useFocusEffect(useCallback(() => {
    if (hasFocused.current) void reload();
    hasFocused.current = true;
    const listener = AppState.addEventListener('change', state => { if (state === 'active') void reload(); });
    return () => listener.remove();
  }, [reload]));
  const activity = useMemo(() => data && getActivityBadges(data), [data]);
  const notice = useNewAttendanceBadges(user?.id, error ? undefined : activity?.recent);
  const verificationLabel = user?.isMemberVerified
    ? '성도 인증 완료'
    : user?.verificationRequestedAt ? '성도 인증 확인 중' : '성도 미인증';

  return <Screen
    title="내 계정"
    right={<Button label="계정 관리" variant="ghost" compact onPress={() => router.push('/account/settings')} />}
    refreshing={loading && !!data}
    onRefresh={() => void reload()}
  >
    <View style={styles.identity}>
      <ProfileAvatar key={user?.profileImageUrl} imageUrl={user?.profileImageUrl} />
      <View style={[common.grow, common.smallGap]}>
        <Text style={styles.name}>{user?.name || '반가운'}님</Text>
        <Row>
          <Badge label={verificationLabel} tone={user?.isMemberVerified ? 'green' : 'gold'} />
          {user?.role === 'admin' && <Badge label="관리자" />}
        </Row>
      </View>
    </View>
    <Section title="나의 배지" right={activity && <Pressable
      accessibilityRole="button" accessibilityLabel="전체 배지 보기" onPress={() => setSheet({ kind: 'catalog' })}
      style={({ pressed }) => [styles.link, pressed && styles.pressed]}
    >
      <Text style={styles.linkLabel}>전체 보기</Text>
      <AppIcon name="chevron-right" size={15} />
    </Pressable>}>
      {notice && <View accessibilityLiveRegion="polite"><Notice>{notice}</Notice></View>}
      {error && <ErrorState message={error} onRetry={() => void reload()} />}
      {loading && !activity && !error && <LoadingState label="나의 배지를 불러오고 있어요" />}
      {activity && <>
        <Text style={styles.count}>{activity.badges.length}개 중 {activity.recent.length}개 획득</Text>
        {activity.recent.length > 0 && <View style={styles.previewRow}>
          {activity.recent.slice(0, 2).map(badge => <BadgePreview key={badge.id} badge={badge} onPress={() => setSheet({ kind: 'detail', id: badge.id, fromCatalog: false })} />)}
        </View>}
        {activity.next ? <Card style={styles.nextCard}>
          <View style={styles.nextSummary}>
            <BadgeArtwork badge={activity.next} size={64} />
            <View style={[common.grow, common.smallGap]}>
              <Text style={common.title}>{activity.next.title}</Text>
              <BadgeProgress badge={activity.next} />
            </View>
          </View>
          {activity.recent.length === 0 && <Body muted>첫 행사에 신청하면 배지를 받을 수 있어요.</Body>}
          <Button label="행사 둘러보기" variant="secondary" compact onPress={exploreEvents} />
        </Card> : <Notice>모든 배지를 모았어요.</Notice>}
      </>}
    </Section>
    <Divider />
    <Pressable
      accessibilityRole="button" onPress={() => router.navigate('/registrations')}
      style={({ pressed }) => [styles.registrationLink, pressed && styles.pressed]}
    >
      <AppIcon name="calendar" size={21} />
      <Text style={[common.title, common.grow]}>내 신청</Text>
      <AppIcon name="chevron-right" size={17} />
    </Pressable>
    {activity && <ActivityBadgeSheet badges={activity.badges} view={sheet} onChange={setSheet} onExplore={exploreEvents} />}
  </Screen>;
}

const styles = StyleSheet.create({
  identity: { flexDirection: 'row', alignItems: 'center', gap: 16, paddingVertical: 8 },
  avatar: { width: 62, height: 62, borderRadius: 31, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.sage, overflow: 'hidden' },
  avatarImage: { width: '100%', height: '100%' },
  name: { fontSize: 24, fontWeight: '800', color: palette.ink },
  count: { color: palette.muted, fontSize: 14, fontVariant: ['tabular-nums'] },
  previewRow: { flexDirection: 'row', gap: 12 },
  link: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 4 },
  linkLabel: { color: palette.forestDark, fontSize: 14, fontWeight: '700' },
  nextCard: { backgroundColor: palette.sageLight },
  nextSummary: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  registrationLink: { minHeight: 48, flexDirection: 'row', alignItems: 'center', gap: 12 },
  pressed: { opacity: 0.72 },
});
