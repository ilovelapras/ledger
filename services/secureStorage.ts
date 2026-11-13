// Small secrets (PIN, sign-in tokens, sync state): the Keychain / Keystore on phones.
// The web build uses secureStorage.web.ts instead.

import * as SecureStore from 'expo-secure-store';

export const secureStorage = {
  getItem: (key: string): string | null => SecureStore.getItem(key),
  setItem: (key: string, value: string): void => SecureStore.setItem(key, value),
  deleteItem: (key: string): void => void SecureStore.deleteItemAsync(key).catch(() => undefined),
};
