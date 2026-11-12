import React from 'react';
import { Platform, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { colors } from './ui/theme';

/** Width of the app on a wide screen; also the widest a bottom sheet gets (components/mm/Sheets.tsx). */
export const COLUMN_WIDTH = 600;

/**
 * Web on a wide screen (iPad, Mac): the app keeps a phone-like column in the middle instead of stretching
 * every row across the window. Phones and narrow windows are unaffected.
 */
function Frame({ children }: { children: React.ReactNode }) {
  if (Platform.OS !== 'web') return <>{children}</>;
  return (
    <View style={{ flex: 1, alignItems: 'center', backgroundColor: colors.line }}>
      <View style={{ flex: 1, width: '100%', maxWidth: COLUMN_WIDTH, backgroundColor: colors.canvas }}>{children}</View>
    </View>
  );
}

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <SafeAreaProvider>
        <Frame>{children}</Frame>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}
