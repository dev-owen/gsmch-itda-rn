import { useCallback } from 'react';
import { StyleSheet, View } from 'react-native';
import { ActivityBadgeIcon } from '@/components/activity-badge-icon';
import { AppIcon } from '@/components/app-icon';
import { AppText as Text } from '@/components/app-text';
import { Body, Button, Card, Screen } from '@/components/ui';
import { getActivityBadges, hasConfirmedAttendance } from '@/domain/activity-badges';
import { useResource } from '@/hooks/use-resource';
import { useActivityProgress } from '@/services/activity-progress';
import { api } from '@/services/api';
import { useSession } from '@/services/session';
import { palette } from '@/theme/tokens';

export default function ActivityBadgesScreen() {
  const progress = useActivityProgress();
  const { user, loading: sessionLoading } = useSession();
  const userId = user?.id;
  const attendance = useResource(useCallback(async () => !!userId && hasConfirmedAttendance(await api.listMyRegistrations()), [userId]));
  const badges = getActivityBadges(progress, attendance.data === true);
  const earned = badges.filter(badge => badge.earned).length;

  const attendanceStatus = userId
    ? attendance.error ? '출석 확인 실패' : attendance.loading ? '출석 확인 중' : undefined
    : sessionLoading ? '출석 확인 중' : '로그인 후 확인';

  return <Screen back title="내 배지" subtitle="활동을 하면 그에 맞는 배지를 받을 수 있어요."
    onRefresh={userId ? () => void attendance.reload() : undefined} refreshing={!!userId && attendance.loading}>
    <View style={styles.progress}>
      <Text accessibilityLiveRegion="polite" style={styles.summary}>{badges.length}개 중 {earned}개 획득</Text>
      <View style={styles.track}><View style={[styles.fill, { width: `${badges.length ? earned * 100 / badges.length : 0}%` }]} /></View>
    </View>
    <View style={styles.grid}>
      {/* Earned badges first, then the ones still to collect. */}
      {[...badges].sort((a, b) => Number(b.earned) - Number(a.earned)).map(badge => {
        const isAttendance = badge.id === 'attendance';
        const status = badge.earned ? '획득 완료' : (isAttendance && attendanceStatus) || '미획득';
        return <Card key={badge.id} style={[styles.badge, badge.earned && styles.earnedBadge]}>
          <ActivityBadgeIcon id={badge.id} muted={!badge.earned} />
          <View style={styles.badgeCopy}>
            <Text style={styles.name}>{badge.name}</Text>
            <Body muted>{badge.description}</Body>
          </View>
          <View style={[styles.statusPill, badge.earned && styles.earnedPill]}>
            <AppIcon name={badge.earned ? 'check' : 'lock'} size={12} color={badge.earned ? palette.forest : palette.muted} />
            <Text style={[styles.status, badge.earned && styles.earnedStatus]}>{status}</Text>
          </View>
          {isAttendance && attendance.error && !badge.earned && <Button label="다시 확인" compact variant="ghost"
            disabled={attendance.loading} onPress={() => void attendance.reload()} />}
        </Card>;
      })}
    </View>
  </Screen>;
}

const styles = StyleSheet.create({
  progress: { gap: 8 },
  track: { height: 8, borderRadius: 4, backgroundColor: palette.stone, overflow: 'hidden' },
  fill: { height: '100%', borderRadius: 4, backgroundColor: palette.forest },
  summary: { fontSize: 14, lineHeight: 22, fontWeight: '700', color: palette.forest },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  badge: { flexBasis: '46%', flexGrow: 1, padding: 12, gap: 8, alignItems: 'flex-start' },
  earnedBadge: { borderColor: palette.limeBorder },
  badgeCopy: { gap: 3, flexGrow: 1 },
  name: { fontSize: 16, lineHeight: 22, fontWeight: '800', color: palette.ink },
  statusPill: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 3, paddingHorizontal: 7,
    borderRadius: 12, backgroundColor: palette.stone, maxWidth: '100%' },
  earnedPill: { backgroundColor: palette.forestLight },
  status: { color: palette.muted, fontSize: 12, lineHeight: 18, fontWeight: '700', flexShrink: 1 },
  earnedStatus: { color: palette.forest },
});
