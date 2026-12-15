import { File, Paths } from 'expo-file-system';
import { API_ORIGIN } from './config';
import type { CacheStorage } from './resource-cache';

// Percent escapes in a file URI would be decoded as path separators.
const prefix = 'itda-content-v1-' + encodeURIComponent(API_ORIGIN).replaceAll('%', '$') + '-';
export const cacheStorage: CacheStorage = {
  async read(key) {
    const file = new File(Paths.cache, prefix + key + '.json');
    return file.exists ? file.text() : null;
  },
  async write(key, value) {
    const file = new File(Paths.cache, prefix + key + '.json');
    const temp = new File(Paths.cache, prefix + key + '.tmp');
    await temp.write(value);
    await temp.move(file, { overwrite: true });
  },
};
