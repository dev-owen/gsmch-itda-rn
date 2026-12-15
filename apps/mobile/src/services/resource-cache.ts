import type { EventItem } from '../domain/types';
import { ApiError, connectionError } from './errors.ts';

export type CacheStorage = {
  read(key: string): Promise<string | null>;
  write(key: string, value: string): Promise<void>;
};

export type ResourceCache<T> = {
  read(): Promise<T | undefined>;
  save(value: T): Promise<void>;
  clear(): Promise<void>;
};

// Keep serving the in-memory copy if disk storage is full or unavailable.
export function createCacheSlot<T>(storage: CacheStorage, key: string) {
  let value: Promise<T | undefined> | undefined;
  let writing = Promise.resolve();
  function read(): Promise<T | undefined> {
    value ??= storage.read(key).then((raw): T | undefined => {
      return raw ? JSON.parse(raw) ?? undefined : undefined;
    }).catch(() => undefined);
    return value;
  }
  function update(change: (previous: T | undefined) => T | undefined) {
    const next = read().then(change);
    value = next;
    writing = writing.then(async () => storage.write(key, JSON.stringify((await next) ?? null))).catch(() => {});
    return writing;
  }
  return { read, update, save: (data: T) => update(() => data), clear: () => update(() => undefined) };
}

// List responses include the public detail fields. Keep one copy so refreshing
// the list also removes withdrawn notices from offline detail navigation.
export function createCollectionCache<T extends { id: string }>(
  storage: CacheStorage, key: string, publicItem: (item: T) => T | undefined,
) {
  const slot = createCacheSlot<{ complete: boolean; items: T[] }>(storage, key);
  const list: ResourceCache<T[]> = {
    async read() { const saved = await slot.read(); return saved?.complete ? saved.items : undefined; },
    save: items => slot.save({ complete: true, items: items.map(publicItem).filter(item => item !== undefined) }),
    clear: slot.clear,
  };
  function detail(id: string): ResourceCache<T> {
    function replace(item?: T) {
      return slot.update(saved => {
        const items = [...(saved?.items ?? [])];
        const index = items.findIndex(previous => previous.id === id);
        if (index >= 0) items.splice(index, 1, ...(item ? [item] : []));
        else if (item) items.push(item);
        return { complete: saved?.complete ?? false, items };
      });
    }
    return {
      async read() { return (await slot.read())?.items.find(item => item.id === id); },
      save: item => replace(publicItem(item)),
      clear: () => replace(),
    };
  }
  return { list, detail };
}

export function publicEvent(item: EventItem): EventItem | undefined {
  if (item.visibility !== 'public' || item.publicationStatus !== 'published') return undefined;
  const announcement = { ...item };
  delete announcement.memberDetails;
  return announcement;
}

export async function loadCachedResource<T>(loader: () => Promise<T>, cache: ResourceCache<T>, offline: boolean,
  current: () => boolean, preview: (value: T) => void) {
  let pending = true;
  const saved = cache.read().catch(() => undefined);
  void saved.then(value => {
    if (pending && current() && value !== undefined) preview(value);
  });
  try {
    if (offline) throw connectionError(false);
    const data = await loader();
    if (current()) void cache.save(data);
    return { data, showingSaved: false };
  } catch (reason) {
    if (reason instanceof ApiError && reason.code === 'NETWORK_ERROR') {
      const data = await saved;
      if (data !== undefined) return { data, showingSaved: true };
    } else if (current() && reason instanceof ApiError && [401, 403, 404, 410].includes(reason.status)) {
      void cache.clear();
    }
    throw reason;
  } finally {
    pending = false;
  }
}
