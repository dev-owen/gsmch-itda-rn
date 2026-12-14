import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '@/components/app-text';
import { AppIcon } from '@/components/app-icon';
import type { DepartureOption, Gender, RetreatAnnouncement, RetreatDetail, RetreatRegistration } from '@/domain/types';
import { formatDate } from '@/components/event-card';
import { Badge, Body, Card, DetailRow, Divider, Row, common } from '@/components/ui';
import { useNow } from '@/hooks/use-now';
import { palette } from '@/theme/tokens';

export function genderLabel(value: Gender | '') { return ({ male: '남성', female: '여성', other: '기타', '': '미입력' })[value]; }
export function departureLabel(camp: RetreatDetail, option: DepartureOption) { return camp.departureOptions.find(item => item.id === option)?.label || ({ main: '본대', late: '후발대', car: '자차', other: '기타' })[option]; }
export function DepartureSummary({ camp, option, note }: { camp: RetreatDetail; option: DepartureOption; note?: string | null }) {
  const departure = camp.departureOptions.find(item => item.id === option);
  return <><DetailRow label="이동 방식" value={departureLabel(camp, option)} />{departure?.departureAt && <DetailRow label="출발 시각" value={formatDate(departure.departureAt)} />}{note && <DetailRow label="출발 메모" value={note} />}</>;
}
export function RetreatChoice({ label, description, selected, disabled = false, onPress }: { label: string; description?: string; selected: boolean; disabled?: boolean; onPress: () => void }) {
  return <Pressable accessibilityRole="radio" accessibilityState={{ selected, checked: selected, disabled }} disabled={disabled} onPress={onPress} style={({ pressed }) => [styles.choice, selected && styles.selected, disabled && styles.locked, pressed && !disabled && { opacity: 0.75 }]}><View style={styles.choiceHeading}><Text style={[styles.choiceLabel, selected && { color: palette.forest }]}>{label}</Text><View style={styles.choiceState}>{selected && disabled && <Text style={styles.lockedLabel}>등록 정보</Text>}<View style={[styles.radio, selected && styles.radioSelected]}>{selected && <AppIcon name="check" size={13} color={palette.white} strokeWidth={2.2} />}</View></View></View>{description && <Text style={styles.choiceDescription}>{description}</Text>}</Pressable>;
}
export function RetreatRegistrationSummary({ camp, registration, includePrayer = true }: { camp: RetreatDetail; registration: RetreatRegistration; includePrayer?: boolean }) {
  return <Card style={styles.receipt}><Row between><Text style={common.title}>{registration.participantName} 님</Text><Badge label={registration.status === 'confirmed' ? '접수 완료' : '신청 취소'} tone={registration.status === 'confirmed' ? 'green' : 'muted'} /></Row><View style={styles.confirmation}><View style={styles.confirmationHeading}><AppIcon name="bookmark" size={16} color={palette.forest} /><Text style={styles.confirmationLabel}>MY RETREAT PASS</Text></View><Text selectable style={styles.confirmationCode}>{registration.confirmationCode}</Text><Text style={styles.confirmationHelp}>현장에서 이름과 함께 보여 주세요.</Text></View><DetailRow label="또래" value={registration.answers.peerGroup} /><DetailRow label="성별" value={genderLabel(registration.answers.gender)} /><DetailRow label="연락처" value={registration.answers.phoneNumber} /><Divider /><DepartureSummary camp={camp} option={registration.answers.departureOption} note={registration.answers.departureNote} />{includePrayer && registration.answers.prayerRequest && <><Divider /><View style={styles.prayerHeading}><AppIcon name="heart" size={16} color={palette.forest} /><Text style={styles.prayerLabel}>함께 기도할 제목</Text></View><Body>{registration.answers.prayerRequest}</Body></>}</Card>;
}
type ScheduleDay = NonNullable<RetreatAnnouncement['schedule']>[number];
const seoulDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit' });
const weekday = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', weekday: 'short' });
function shortDay(date: string) {
  const [, month, day] = date.split('-').map(Number);
  return `${month}/${day} (${weekday.format(new Date(`${date}T00:00:00+09:00`))})`;
}

function minutes(time: string) {
  const match = /^(\d{1,2}):(\d{2})/.exec(time);
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}
function durationLabel(start: string, end?: string) {
  const from = minutes(start);
  const to = end ? minutes(end) : null;
  if (from === null || to === null || to <= from) return null;
  const length = to - from;
  return [Math.floor(length / 60) && `${Math.floor(length / 60)}시간`, length % 60 && `${length % 60}분`].filter(Boolean).join(' ');
}
/** Worship, meals and travel get their own colour so the day's rhythm reads at a glance. */
function itemTone(title: string) {
  if (/집회|예배|말씀|묵상|기도/.test(title)) return palette.forest;
  if (/식사|간식/.test(title)) return palette.gold;
  if (/출발|도착|집결|이동/.test(title)) return '#2F5BB7';
  return '#B5C1AB';
}

/**
 * Day tabs + time column timetable (ClassPass schedule, Outlook agenda). One day at a time
 * instead of three stacked cards; each row shows the start time and how long it runs, and on
 * the retreat days the current session is marked "진행 중".
 */
export function RetreatSchedule({ schedule }: { schedule: NonNullable<RetreatAnnouncement['schedule']> }) {
  const now = useNow();
  const today = seoulDate.format(now);
  const todayIndex = schedule.findIndex(day => day.date === today);
  const [picked, setPicked] = useState<number | null>(null);
  const selectedIndex = Math.min(picked ?? Math.max(todayIndex, 0), schedule.length - 1);
  const day: ScheduleDay | undefined = schedule[selectedIndex];
  if (!day) return null;
  const isToday = day.date === today;
  const clock = minutes(new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)) ?? 0;
  const currentIndex = isToday ? day.items.findLastIndex(item => (minutes(item.time) ?? Infinity) <= clock) : -1;

  return <View style={styles.schedule}>
    {schedule.length > 1 && <View accessibilityRole="tablist" style={styles.dayTabs}>
      {schedule.map((item, index) => {
        const active = index === selectedIndex;
        return <Pressable key={item.label} accessibilityRole="tab" accessibilityState={{ selected: active }} onPress={() => setPicked(index)}
          style={({ pressed }) => [styles.dayTab, active && styles.dayTabActive, pressed && { opacity: 0.75 }]}>
          <Text style={[styles.dayTabLabel, active && styles.dayTabLabelActive]}>{index + 1}일차</Text>
          {item.date && <Text style={[styles.dayTabDate, active && styles.dayTabDateActive]}>{shortDay(item.date)}</Text>}
        </Pressable>;
      })}
    </View>}
    <Card style={styles.dayCard}>
      <View style={styles.dayHeading}>
        <Text accessibilityRole="header" style={styles.dayTitle}>{day.label}</Text>
        <Text style={styles.dayMeta}>{[day.date && formatDate(`${day.date}T00:00:00+09:00`, true), `일정 ${day.items.length}개`].filter(Boolean).join(' · ')}</Text>
      </View>
      {day.items.map((item, index) => {
        const current = index === currentIndex;
        const duration = durationLabel(item.time, day.items[index + 1]?.time);
        return <View key={`${item.time}-${item.title}`} style={[styles.scheduleRow, index > 0 && styles.scheduleDivider, current && styles.currentRow]}>
          <View style={styles.timeColumn}>
            <Text style={[styles.scheduleTime, current && { color: palette.forest }]}>{item.time}</Text>
            {duration && <Text style={styles.duration}>{duration}</Text>}
          </View>
          <View style={[styles.toneBar, { backgroundColor: itemTone(item.title) }]} />
          <View style={styles.scheduleContent}>
            <Text style={styles.scheduleTitle}>{item.title}</Text>
            {item.description && <Text style={styles.scheduleDescription}>{item.description}</Text>}
            {current && <Text style={styles.nowLabel}>진행 중</Text>}
          </View>
        </View>;
      })}
    </Card>
  </View>;
}
const styles = StyleSheet.create({
  choice: { paddingHorizontal: 16, paddingVertical: 14, borderWidth: 1, borderColor: palette.border, borderRadius: 18, backgroundColor: palette.stone, gap: 5 },
  selected: { backgroundColor: palette.sage, borderColor: palette.limeBorder }, locked: { opacity: 0.78 },
  choiceHeading: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  choiceLabel: { flex: 1, fontSize: 15, lineHeight: 24, fontWeight: '600', color: palette.ink },
  choiceState: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lockedLabel: { color: palette.forest, fontSize: 12, lineHeight: 20 },
  radio: { width: 22, height: 22, borderRadius: 11, borderWidth: 1, borderColor: palette.muted, alignItems: 'center', justifyContent: 'center' },
  radioSelected: { backgroundColor: palette.forest, borderColor: palette.forest },
  choiceDescription: { fontSize: 12, lineHeight: 21, color: palette.muted },
  receipt: { borderRadius: 25, gap: 14 },
  confirmation: { backgroundColor: palette.sageLight, borderRadius: 19, padding: 19, gap: 11, marginVertical: 5 },
  confirmationHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  confirmationLabel: { color: palette.forest, fontSize: 12, lineHeight: 20, letterSpacing: 1.3 },
  confirmationCode: { color: palette.forestDark, fontSize: 28, lineHeight: 40, fontWeight: '600', letterSpacing: 1.3 },
  confirmationHelp: { color: palette.muted, fontSize: 12, lineHeight: 20 },
  prayerHeading: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  prayerLabel: { color: palette.forest, fontSize: 12, lineHeight: 22 },
  schedule: { gap: 12 },
  dayTabs: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: 18, backgroundColor: palette.stone },
  dayTab: { flex: 1, minHeight: 52, borderRadius: 14, alignItems: 'center', justifyContent: 'center', paddingVertical: 6 },
  dayTabActive: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
  dayTabLabel: { color: palette.muted, fontSize: 14, lineHeight: 20, fontWeight: '700' },
  dayTabLabelActive: { color: palette.forestDark, fontWeight: '800' },
  dayTabDate: { color: palette.muted, fontSize: 11, lineHeight: 16, fontVariant: ['tabular-nums'] },
  dayTabDateActive: { color: palette.forest },
  dayCard: { borderRadius: 22, paddingHorizontal: 16, paddingVertical: 16, gap: 0 },
  dayHeading: { gap: 2, paddingBottom: 12 },
  dayTitle: { color: palette.forestDark, fontSize: 18, lineHeight: 26, fontWeight: '800', letterSpacing: -0.3 },
  dayMeta: { color: palette.muted, fontSize: 12, lineHeight: 18, fontVariant: ['tabular-nums'] },
  scheduleRow: { flexDirection: 'row', gap: 12, paddingVertical: 12, alignItems: 'stretch' },
  scheduleDivider: { borderTopWidth: 1, borderTopColor: palette.border },
  currentRow: { backgroundColor: palette.sageLight, marginHorizontal: -10, paddingHorizontal: 10, borderRadius: 14, borderTopColor: 'transparent' },
  timeColumn: { width: 58, gap: 1 },
  scheduleTime: { fontSize: 15, lineHeight: 22, color: palette.ink, fontWeight: '800', fontVariant: ['tabular-nums'] },
  duration: { fontSize: 11, lineHeight: 16, color: palette.muted, fontVariant: ['tabular-nums'] },
  toneBar: { width: 3, borderRadius: 2 },
  scheduleContent: { flex: 1, gap: 3, justifyContent: 'center' },
  scheduleTitle: { fontSize: 15, lineHeight: 22, color: palette.ink, fontWeight: '700' },
  scheduleDescription: { fontSize: 13, lineHeight: 19, color: palette.muted },
  nowLabel: { alignSelf: 'flex-start', marginTop: 2, paddingHorizontal: 8, paddingVertical: 1, borderRadius: 10, overflow: 'hidden', backgroundColor: palette.forest, color: palette.white, fontSize: 11, lineHeight: 17, fontWeight: '800' },
});
