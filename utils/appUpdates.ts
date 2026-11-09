// More → Check for updates and the version line under it. Native: expo-updates (`eas update`). Web: appUpdates.web.ts.

import Constants from 'expo-constants';
import * as Updates from 'expo-updates';

/** False in Expo Go and development builds. */
export const updatesEnabled = (): boolean => Updates.isEnabled;

/** 'ready' = downloaded; restartApp() starts it. */
export async function checkForUpdate(): Promise<'up-to-date' | 'ready'> {
  if (!(await Updates.checkForUpdateAsync()).isAvailable) return 'up-to-date';
  await Updates.fetchUpdateAsync();
  return 'ready';
}

export function restartApp(): void {
  void Updates.reloadAsync();
}

/** "Ledger 1.1.0 · update 23 Oct 2026", or "· built-in" while the APK's own code runs. */
export function versionLabel(): string {
  const base = `Ledger ${Constants.expoConfig?.version ?? ''}`;
  if (!Updates.isEnabled) return base;
  if (Updates.isEmbeddedLaunch || !Updates.createdAt) return `${base} · built-in`;
  return `${base} · update ${shortDate(Updates.createdAt)}`;
}

export function shortDate(d: Date): string {
  return `${d.getDate()} ${d.toLocaleString('en', { month: 'short' })} ${d.getFullYear()}`;
}
