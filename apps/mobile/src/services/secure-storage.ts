import { Platform } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { API_ORIGIN } from './config';

// Store builds share the app identifier and can replace one another on a device.
const storagePrefix = API_ORIGIN === 'https://itda-api-staging.gsmch-youth-dev.workers.dev' ? 'staging.' : '';
const webMemory = new Map<string, string>();
export const secureStorage = {
  getItem(name: string) {
    const key = storagePrefix + name;
    return Platform.OS === 'web' ? webMemory.get(key) ?? null : SecureStore.getItem(key);
  },
  setItem(name: string, value: string) {
    const key = storagePrefix + name;
    if (Platform.OS === 'web') webMemory.set(key, value);
    else SecureStore.setItem(key, value);
  },
  async getItemAsync(name: string) {
    const key = storagePrefix + name;
    return Platform.OS === 'web' ? webMemory.get(key) ?? null : SecureStore.getItemAsync(key);
  },
  async setItemAsync(name: string, value: string) {
    const key = storagePrefix + name;
    if (Platform.OS === 'web') webMemory.set(key, value);
    else await SecureStore.setItemAsync(key, value);
  },
};

export async function removeSecureValue(name: string) {
  const key = storagePrefix + name;
  if (Platform.OS === 'web') webMemory.delete(key);
  else await SecureStore.deleteItemAsync(key);
}
