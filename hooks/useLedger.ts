import { useCallback, useMemo } from 'react';
import { Alert } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { create } from 'zustand';
import type { Db } from '../db/client';
import type { PeriodPrefs } from '../domain/periods';
import { getSettings, type Settings } from '../db/settings';
import { ledgerDb } from '../services/ledgerDb';

interface LedgerState {
  /** Bumped after every write so every query hook re-runs. */
  version: number;
  bump: () => void;
}

export const useLedgerStore = create<LedgerState>((set) => ({
  version: 0,
  bump: () => set((s) => ({ version: s.version + 1 })),
}));

/** The ledger database. On web it is the in-memory copy (services/ledgerDb.web.ts), not the provider's file. */
export function useDb(): Db {
  const file = useSQLiteContext();
  return ledgerDb() ?? file;
}

/** Run a synchronous repository read; re-runs when data changes or deps change. */
export function useLedgerQuery<T>(fn: (db: Db) => T, deps: unknown[]): T {
  const db = useDb();
  const version = useLedgerStore((s) => s.version);
  // The caller's deps are spread in, so the linter can't check them: callers list what `fn` reads.
  // eslint-disable-next-line react-hooks/exhaustive-deps, react-hooks/use-memo
  return useMemo(() => fn(db), [db, version, ...deps]);
}

export function useSettings(): Settings {
  return useLedgerQuery(getSettings, []);
}

/** Month start day and week start, for the period helpers in domain/periods.ts. */
export function usePeriodPrefs(): PeriodPrefs {
  const s = useSettings();
  return { monthStartDay: s.monthStartDay, weekStart: s.weekStart };
}

export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

/**
 * Run a write, refresh all queries, and surface failures as an alert.
 * Returns the write's result, or undefined if it failed.
 */
export function useMutation() {
  const db = useDb();
  const bump = useLedgerStore((s) => s.bump);
  return useCallback(
    <T,>(fn: (db: Db) => T, failTitle = 'Could not save'): T | undefined => {
      try {
        const result = fn(db);
        bump();
        return result;
      } catch (e) {
        Alert.alert(failTitle, errorMessage(e));
        return undefined;
      }
    },
    [db, bump]
  );
}
