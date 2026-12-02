import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import type { ActivityBadge } from '@/domain/activity-badges';
import { secureStorage } from '@/services/secure-storage';

const seenOnDevice = new Map<string, Set<string>>();

function unseenAttendanceBadges(userId: string, earned: ActivityBadge[]) {
  const key = `itda.attendance-badges.${userId.replace(/[^a-zA-Z0-9.-]/g, character => `_${character.charCodeAt(0).toString(16)}_`)}`;
  const seen = seenOnDevice.get(key) ?? new Set<string>();
  if (!seenOnDevice.has(key)) {
    try {
      const saved = Platform.OS === 'web' ? globalThis.localStorage.getItem(key) : secureStorage.getItem(key);
      saved?.split(',').forEach(id => seen.add(id));
    } catch { /* An unavailable store only limits notices to the current app session. */ }
    seenOnDevice.set(key, seen);
  }
  const unseen = earned.filter(badge => badge.id !== 'first-registration' && !seen.has(badge.id));
  if (!unseen.length) return unseen;
  unseen.forEach(badge => seen.add(badge.id));
  try {
    const value = [...seen].join(',');
    if (Platform.OS === 'web') globalThis.localStorage.setItem(key, value);
    else secureStorage.setItem(key, value);
  } catch { /* Keep the in-memory acknowledgement. */ }
  return unseen;
}

export function useNewAttendanceBadges(userId: string | undefined, earned: ActivityBadge[] | undefined) {
  const focused = useIsFocused();
  const [notice, setNotice] = useState<string>();
  useEffect(() => {
    let active = true;
    void Promise.resolve().then(() => {
      if (!active) return;
      if (!focused) {
        setNotice(undefined);
        return;
      }
      if (!userId || !earned) return;
      const unseen = unseenAttendanceBadges(userId, earned);
      if (unseen.length) setNotice(unseen.length === 1 ? `‘${unseen[0].title}’ 배지를 받았어요.` : `새 배지 ${unseen.length}개를 받았어요.`);
    });
    return () => { active = false; };
  }, [earned, focused, userId]);
  useEffect(() => {
    if (!notice) return;
    const timer = setTimeout(() => setNotice(undefined), 6000);
    return () => clearTimeout(timer);
  }, [notice]);
  return notice;
}
