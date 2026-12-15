import type { PublishedMinistryTeam } from '@/domain/ministry-teams';
import type { RetreatAnnouncement, RetreatDetail, TeamNews } from '@/domain/types';
import { cacheStorage } from './cache-storage';
import { createCacheSlot, createCollectionCache, publicEvent } from './resource-cache';

export const eventsCache = createCollectionCache(cacheStorage, 'events', publicEvent);
export const newsCache = createCollectionCache<TeamNews>(cacheStorage, 'news', item => item);
export const ministriesCache = createCacheSlot<PublishedMinistryTeam[]>(cacheStorage, 'ministries');
export const retreatHomeCache = createCacheSlot<{ announcement: RetreatAnnouncement } | { retreat: RetreatDetail }>(cacheStorage, 'retreat-home');
