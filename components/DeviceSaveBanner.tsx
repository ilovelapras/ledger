import React from 'react';
import { Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useDeviceSave } from '../services/deviceSave';

/**
 * Web: a bar across the top while the latest changes are not stored on this device (services/ledgerDb.web.ts
 * retries every few seconds and the bar goes away when it works). Never shows on the phones. Mounted once, in the
 * root layout.
 */
export function DeviceSaveBanner() {
  const { failing, error } = useDeviceSave();
  const { top } = useSafeAreaInsets();
  if (!failing) return null;
  return (
    <View pointerEvents="none" className="absolute left-0 right-0 z-50 px-4" style={{ top: top + 4 }}>
      <View accessibilityRole="alert" accessibilityLiveRegion="assertive" className="rounded-xl bg-danger-soft px-4 py-3">
        <Text className="text-sm font-semibold text-danger">Latest changes not stored on this device yet</Text>
        <Text className="mt-0.5 text-xs text-ink-2">
          Retrying. Keep the app open until this goes away.{error ? ` (${error})` : ''}
        </Text>
      </View>
    </View>
  );
}
