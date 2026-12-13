// This phone's choices for automatic import (which features are on, which were already offered at setup).
// Stored as `capture_*` settings, which restore and Drive sync leave alone (DEVICE_SETTING_PREFIXES in backup.ts).

import type { Db } from './client';
import { getSetting, setSetting } from './settings';

const OFFERED = 'capture_offered';

export function isCaptureOn(db: Db, key: string): boolean {
  return getSetting(db, `capture_${key}`) === '1';
}

export function setCaptureOn(db: Db, key: string, on: boolean): void {
  setSetting(db, `capture_${key}`, on ? '1' : '0');
}

/** Features already offered on this phone (shown at setup, taken or skipped). */
export function offeredCapture(db: Db): string[] {
  return (getSetting(db, OFFERED) ?? '').split(',').filter(Boolean);
}

/** Of `available`, the ones this phone hasn't been offered yet: a later update adding a feature offers just that one. */
export function unofferedCapture(db: Db, available: string[]): string[] {
  const seen = new Set(offeredCapture(db));
  return available.filter((k) => !seen.has(k));
}

export function markCaptureOffered(db: Db, keys: string[]): void {
  setSetting(db, OFFERED, [...new Set([...offeredCapture(db), ...keys])].join(','));
}
