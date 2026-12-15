import { API_ORIGIN } from './config';
import type { CacheStorage } from './resource-cache';

const prefix = 'itda-content-v1:' + API_ORIGIN + ':';
export const cacheStorage: CacheStorage = {
  async read(key) { return localStorage.getItem(prefix + key); },
  async write(key, value) { localStorage.setItem(prefix + key, value); },
};
