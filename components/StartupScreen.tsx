import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Platform, Text, View } from 'react-native';
import { create } from 'zustand';
import { colors, PrimaryButton } from './ui';

/** Set by the root layout: `ready` once the database is open and set up, `error` if that failed. */
export const useStartup = create<{ ready: boolean; error?: string }>(() => ({ ready: false }));

/** Wait this long before saying "Opening…", so a quick start doesn't flash it. */
const QUIET_MS = 700;

/**
 * Covers the app until its data is open. Without it, a slow or failed start was a blank white page (SQLiteProvider
 * shows nothing while it opens and crashes the page on an error). Mounted once, in the root layout.
 */
export function StartupScreen() {
  const { ready, error } = useStartup();
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setSlow(true), QUIET_MS);
    return () => clearTimeout(t);
  }, []);
  if (ready) return null;
  return (
    <View className="absolute inset-0 items-center justify-center bg-canvas px-8">
      {error ? (
        <View accessibilityRole="alert" className="w-full max-w-sm items-center">
          <Text className="text-center text-lg font-semibold text-ink">Couldn&apos;t open your data</Text>
          <Text className="mt-2 text-center text-sm text-ink-2">
            {Platform.OS === 'web'
              ? 'Tap Reload. If it happens again, close Ledger completely (swipe it away) and open it from its icon.'
              : 'Close Ledger completely and open it again.'}
          </Text>
          <Text selectable className="mt-3 text-center text-xs text-muted">
            {error}
          </Text>
          {Platform.OS === 'web' && (
            <PrimaryButton label="Reload" onPress={() => window.location.reload()} className="mt-6 self-stretch" />
          )}
        </View>
      ) : (
        slow && (
          <View className="items-center">
            <ActivityIndicator color={colors.brandText} />
            <Text className="mt-3 text-sm text-muted">Opening…</Text>
          </View>
        )
      )}
    </View>
  );
}
