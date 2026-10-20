// Browsers have no Keychain: keep these values in localStorage, alongside the database the browser already holds.

export const secureStorage = {
  getItem: (key: string): string | null => localStorage.getItem(key),
  setItem: (key: string, value: string): void => localStorage.setItem(key, value),
  deleteItem: (key: string): void => localStorage.removeItem(key),
};
