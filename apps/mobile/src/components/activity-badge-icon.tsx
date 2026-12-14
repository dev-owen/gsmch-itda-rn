import { Image } from 'expo-image';
import type { ActivityBadgeId } from '@/domain/activity-badges';

const images: Record<ActivityBadgeId, number> = {
  attendance: require('@/assets/images/badges/attendance.png'),
  news: require('@/assets/images/badges/news.png'),
  ministry: require('@/assets/images/badges/ministry.png'),
  explorer: require('@/assets/images/badges/explorer.png'),
  'first-answer': require('@/assets/images/badges/first-answer.png'),
  'quiz-complete': require('@/assets/images/badges/quiz-complete.png'),
};

export function ActivityBadgeIcon({ id, size = 68, muted = false }: { id: ActivityBadgeId; size?: number; muted?: boolean }) {
  return <Image source={images[id]} contentFit="contain" accessible={false} aria-hidden
    style={{ width: size, height: size, opacity: muted ? 0.46 : 1 }} />;
}
