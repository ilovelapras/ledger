import React from 'react';
import type { ComponentProps } from 'react';
import { Platform, type ColorValue } from 'react-native';
import { Redirect } from 'expo-router';
import { Tabs } from 'expo-router/js-tabs';
import { Ionicons } from '@expo/vector-icons';
import { unofferedCapture } from '../../db/capture';
import { useLedgerQuery, useSettings } from '../../hooks/useLedger';
import { availableCapture } from '../../services/capture';
import { colors } from '../../components/ui/theme';

type IconName = ComponentProps<typeof Ionicons>['name'];

function icon(name: IconName, focusedName: IconName) {
  // The tab bar passes our tint colours (plain strings); its ColorValue type also allows null.
  return function TabIcon({ color, focused, size }: { color: ColorValue; focused: boolean; size: number }) {
    return <Ionicons name={focused ? focusedName : name} color={typeof color === 'string' ? color : undefined} size={size} />;
  };
}

export default function TabsLayout() {
  const settings = useSettings();
  // Once per phone: offer import features it hasn't been offered (books set up before them, or a new one in an update).
  const unoffered = useLedgerQuery((db) => unofferedCapture(db, availableCapture().map((f) => f.key)).length, []);
  if (!settings.onboarded) return <Redirect href="/onboarding" />;
  if (unoffered) return <Redirect href="/onboarding/import" />;

  return (
    <Tabs
      screenOptions={{
        // Selected tab: ink icon and label on a soft yellow tint; the others in the secondary text colour.
        tabBarActiveTintColor: colors.ink,
        tabBarInactiveTintColor: colors.muted,
        tabBarActiveBackgroundColor: colors.brandSoft,
        headerStyle: { backgroundColor: colors.canvas },
        headerTitleStyle: { color: colors.ink },
        headerShadowVisible: false,
        // The tabs' header is React Navigation's on every platform: 8 + HeaderAction's own 8 from the edge.
        headerRightContainerStyle: { paddingRight: 8 },
        // Web: the 49 px bar keeps a 28 px box for the icon, leaving the label 10 px of height, and the browser cuts
        // off the lower half of its 10 px text. A 24 px box (the icon itself is 25) leaves the label room.
        ...(Platform.OS === 'web' ? { tabBarIconStyle: { height: 24 } } : {}),
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Trans.', tabBarIcon: icon('book-outline', 'book') }} />
      <Tabs.Screen name="stats" options={{ title: 'Stats', tabBarIcon: icon('pie-chart-outline', 'pie-chart') }} />
      <Tabs.Screen name="accounts" options={{ title: 'Accounts', tabBarIcon: icon('wallet-outline', 'wallet') }} />
      <Tabs.Screen name="more" options={{ title: 'More', tabBarIcon: icon('ellipsis-horizontal-circle-outline', 'ellipsis-horizontal-circle') }} />
    </Tabs>
  );
}
