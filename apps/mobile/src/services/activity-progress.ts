import { useEffect, useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { awardActivity, emptyProgress, restoreActivityProgress, type Activity, type ActivityProgress } from '@/domain/activity-badges';
import { secureStorage } from '@/services/secure-storage';

const storageKey = 'itda.activity-progress.v1';
const listeners = new Set<() => void>();
let progress = emptyProgress;
let loaded: Promise<void> | undefined;
let pending: Promise<ActivityProgress | undefined> = Promise.resolve(undefined);
let needsSave = false;

function publish(next: ActivityProgress) {
  if (next === progress) return;
  progress = next;
  listeners.forEach(listener => listener());
}

function load() {
  return loaded ??= (async () => {
    try {
      const raw = Platform.OS === 'web' ? globalThis.localStorage?.getItem(storageKey) : await secureStorage.getItemAsync(storageKey);
      if (raw) publish(restoreActivityProgress(JSON.parse(raw)));
    } catch {
      // Keep badges available for the current session if local storage is unavailable.
    }
  })();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function useActivityProgress() {
  useEffect(() => { void load(); }, []);
  return useSyncExternalStore(subscribe, () => progress, () => emptyProgress);
}

export function recordActivity(activity: Activity) {
  pending = pending.then(async () => {
    await load();
    const next = awardActivity(progress, activity);
    const changed = next !== progress;
    if (changed) {
      needsSave = true;
      publish(next);
    }
    if (needsSave) {
      try {
        const value = JSON.stringify(next);
        if (Platform.OS === 'web') globalThis.localStorage?.setItem(storageKey, value);
        else await secureStorage.setItemAsync(storageKey, value);
        needsSave = false;
      } catch {
        // A later activity can retry saving the in-memory progress.
      }
    }
    return changed ? next : undefined;
  });
  return pending;
}
