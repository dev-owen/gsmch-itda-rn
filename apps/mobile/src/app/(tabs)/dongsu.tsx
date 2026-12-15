import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { AppText as Text } from '@/components/app-text';
import { AnnouncementLinks, openAnnouncementLink } from '@/components/announcement-links';
import { AppIcon } from '@/components/app-icon';
import { CommunityArtwork } from '@/components/community-artwork';
import { GreenGradient } from '@/components/green-gradient';
import { api } from '@/services/api';
import { retreatHomeCache } from '@/services/public-content';
import { useAction, useResource } from '@/hooks/use-resource';
import { RetreatSchedule } from '@/components/retreat-ui';
import { Badge, Body, Button, Card, ErrorState, LoadingState, Notice, Screen, Section } from '@/components/ui';
import { elevation, palette } from '@/theme/tokens';

const monthDay = (value: string) => new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', month: 'numeric', day: 'numeric', weekday: 'short' }).format(new Date(value));

export default function DongsuScreen() {
  const resource = useResource(api.getRetreatHome, '', retreatHomeCache);
  const action = useAction();
  if (resource.loading && !resource.data) return <Screen title="느동수"><LoadingState label="수련회 안내를 불러오고 있어요" /></Screen>;
  if (resource.error || !resource.data) return <Screen title="느동수"><ErrorState message={resource.error || '수련회 안내를 불러오지 못했습니다.'} onRetry={() => void resource.reload()} /></Screen>;
  if ('announcement' in resource.data) {
    const { title, slogan, meaning, scriptureReference, location, contact, schedule } = resource.data.announcement;
    return <Screen title={title} showingSaved={resource.showingSaved} refreshing={resource.loading} onRefresh={() => void resource.reload()}>
      <Card style={styles.hero}>
        <GreenGradient light />
        <Text accessibilityRole="header" style={styles.theme}>{slogan}</Text>
        <Body>{meaning}</Body>
        <View style={styles.scriptureRow}>
          <View style={styles.scriptureIcon}><AppIcon name="book" size={17} color={palette.forest} /></View>
          <View style={styles.scriptureWords}><Text style={styles.reference}>주제말씀</Text><Text style={styles.scripture}>{scriptureReference}</Text></View>
        </View>
      </Card>
      {(location || contact) && <View style={styles.quickActions}>
        {location && <QuickAction icon="map-pin" label="길찾기" caption={location.name} disabled={action.busy}
          onPress={() => void action.run(() => openAnnouncementLink(location.mapUrl))} />}
        {contact && <QuickAction icon="phone" label="문의 전화" caption={contact.name} disabled={action.busy}
          onPress={() => void action.run(() => Linking.openURL(`tel:${contact.phoneNumber}`))} />}
      </View>}
      {action.error && <Notice danger>{action.error}</Notice>}
      {location && <Section title="장소"><Card>
        <Text style={styles.summaryValue}>{location.name}</Text>
        <Body>{location.address}</Body>
        <Body muted>내비게이션에서 여주‘중앙’청소년수련원을 검색해 주세요. ‘중앙’이 들어간 이름인지 꼭 확인해 주세요.</Body>
        <Button label="네이버 지도에서 보기" icon="map-pin" variant="secondary" disabled={action.busy}
          onPress={() => void action.run(() => openAnnouncementLink(location.mapUrl))} />
      </Card></Section>}
      {!!schedule?.length && <Section title="타임테이블"><RetreatSchedule schedule={schedule} /></Section>}
      {contact && <Section title="수련회 문의">
        <Button label={`${contact.name} · ${contact.phoneNumber}`} variant="secondary" icon="phone" disabled={action.busy}
          onPress={() => void action.run(() => Linking.openURL(`tel:${contact.phoneNumber}`))} />
      </Section>}
    </Screen>;
  }
  const camp = resource.data.retreat;
  const year = new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', year: 'numeric' }).format(new Date(camp.startsAt));
  return <Screen title="느헤미야 동계수련회" showingSaved={resource.showingSaved} refreshing={resource.loading} onRefresh={() => void resource.reload()}>
    <Card style={styles.hero}>
      <GreenGradient light />
      {camp.isDemo && <Badge label="가상 행사" tone="gold" />}
      <View style={styles.heroMain}>
        <View style={styles.heroWords}><Text accessibilityRole="header" style={styles.theme}>{camp.theme.replace(/,\s*/, ',\n')}</Text></View>
        <CommunityArtwork variant="retreat" compact style={styles.heroArtwork} />
      </View>
      <View style={styles.scriptureRow}><View style={styles.scriptureIcon}><AppIcon name="book" size={17} color={palette.forest} /></View><View style={styles.scriptureWords}><Text style={styles.scripture}>“{camp.scripture.excerpt}”</Text><Text style={styles.reference}>{camp.scripture.reference}</Text></View></View>
    </Card>
    {camp.isDemo && <View style={styles.demoNote}><AppIcon name="tent" size={17} color={palette.muted} /><Text style={styles.demoText}>앱 체험을 위한 가상 행사예요. 일정·장소·말씀은 실제 교회 공지가 아닙니다.</Text></View>}

    <View style={styles.summaryPair}>
      <View style={[styles.summaryCard, styles.whenCard]}><View style={styles.summaryHeading}><AppIcon name="calendar" size={19} color={palette.forest} /><Text style={styles.summaryLabel}>언제 만날까요</Text></View><Text style={styles.summaryValue}>{monthDay(camp.startsAt)}{`\n`}— {monthDay(camp.endsAt)}</Text><Text style={styles.summaryCaption}>{year} · 함께하는 2박 3일</Text></View>
      <View style={[styles.summaryCard, styles.whereCard]}><View style={styles.summaryHeading}><AppIcon name="map-pin" size={19} color={palette.forest} /><Text style={styles.summaryLabel}>함께할 곳</Text></View><Text style={styles.summaryValue}>{camp.location.name}</Text><Text style={styles.summaryCaption}>{camp.location.address}</Text></View>
    </View>

    <View style={styles.introduction}><View style={styles.introRule} /><Text accessibilityRole="header" style={styles.introTitle}>서로의 삶을{`\n`}함께 세우는 시간.</Text><Body muted>{camp.description}</Body></View>
    <Section title="함께 보낼 3일" right={<Text style={styles.sectionNote}>말씀과 쉼</Text>}><RetreatSchedule schedule={camp.schedule} /></Section>

    <AnnouncementLinks links={camp.event.externalLinks} />
    <View style={styles.footer}><View style={styles.footerMark}><AppIcon name="heart" size={17} color={palette.forest} /></View><Text style={styles.footerTitle}>함께여서 더 따뜻한 겨울.</Text><Text style={styles.footerText}>선한목자 젊은이교회</Text></View>
  </Screen>;
}
function QuickAction({ icon, label, caption, onPress, disabled }: { icon: 'map-pin' | 'phone'; label: string; caption: string; onPress: () => void; disabled?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${caption}`} disabled={disabled} onPress={onPress}
    style={({ pressed }) => [styles.quickAction, pressed && { opacity: 0.75 }]}>
    <View style={styles.quickIcon}><AppIcon name={icon} size={19} color={palette.white} /></View>
    <View style={styles.quickCopy}><Text style={styles.quickLabel}>{label}</Text><Text numberOfLines={1} style={styles.quickCaption}>{caption}</Text></View>
  </Pressable>;
}

const styles = StyleSheet.create({
  quickActions: { flexDirection: 'row', gap: 10 },
  quickAction: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 10, padding: 12, borderRadius: 18, backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border, ...elevation.card },
  quickIcon: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', backgroundColor: palette.forestDark },
  quickCopy: { flex: 1, minWidth: 0 },
  quickLabel: { color: palette.ink, fontSize: 15, lineHeight: 21, fontWeight: '800' },
  quickCaption: { color: palette.muted, fontSize: 12, lineHeight: 17 },
  hero: { backgroundColor: palette.sage, borderColor: palette.border, padding: 20, gap: 16, borderRadius: 26, overflow: 'hidden' },
  heroMain: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: 16 },
  heroWords: { flex: 1, flexBasis: 145, minWidth: 145, gap: 16 },
  theme: { color: palette.forestDark, fontSize: 28, lineHeight: 38, fontWeight: '800', letterSpacing: -0.8 },
  heroArtwork: { width: 108, height: 146, borderRadius: 54, borderWidth: 4, borderColor: palette.surface },
  scriptureRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 11, backgroundColor: palette.surface, borderRadius: 20, padding: 16 },
  scriptureIcon: { width: 35, height: 35, alignItems: 'center', justifyContent: 'center', borderRadius: 18, backgroundColor: palette.sageLight },
  scriptureWords: { flex: 1, gap: 7 }, scripture: { color: palette.ink, fontSize: 16, lineHeight: 27 },
  reference: { color: palette.muted, fontSize: 12, lineHeight: 20 },
  demoNote: { flexDirection: 'row', alignItems: 'flex-start', gap: 9, paddingHorizontal: 3, marginTop: -5 },
  demoText: { flex: 1, color: palette.muted, fontSize: 12, lineHeight: 21 },
  summaryPair: { flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  summaryCard: { flex: 1, flexBasis: 145, minWidth: 140, padding: 18, borderRadius: 24, gap: 16 },
  whenCard: { backgroundColor: palette.sageLight }, whereCard: { backgroundColor: palette.surface, borderWidth: 1, borderColor: palette.border },
  summaryHeading: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 7 },
  summaryLabel: { color: palette.forest, fontSize: 12, lineHeight: 20, fontWeight: '600' },
  summaryValue: { color: palette.forestDark, fontSize: 16, lineHeight: 27, fontWeight: '600', letterSpacing: -0.6 },
  summaryCaption: { color: palette.muted, fontSize: 12, lineHeight: 21 },
  introduction: { paddingHorizontal: 3, paddingVertical: 20, gap: 18 },
  introRule: { width: 32, height: 4, borderRadius: 2, backgroundColor: palette.accent },
  introTitle: { color: palette.ink, fontSize: 26, lineHeight: 39, letterSpacing: -0.6, fontWeight: '700' },
  sectionNote: { color: palette.muted, fontSize: 12, lineHeight: 20 },
  footer: { paddingTop: 16, paddingBottom: 23, gap: 7, alignItems: 'center' },
  footerMark: { width: 37, height: 37, borderRadius: 19, backgroundColor: palette.sageLight, alignItems: 'center', justifyContent: 'center', marginBottom: 7 },
  footerTitle: { color: palette.forest, fontSize: 16, lineHeight: 26 },
  footerText: { color: palette.muted, fontSize: 12, lineHeight: 20 },
});
