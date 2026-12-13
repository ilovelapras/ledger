import './global.css';
import React from 'react';
import { Platform } from 'react-native';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider, type SQLiteDatabase } from 'expo-sqlite';
import { AlertHost } from '../components/AlertHost';
import { DeviceSaveBanner } from '../components/DeviceSaveBanner';
import { StartupScreen, useStartup } from '../components/StartupScreen';
import { Providers } from '../components/Providers';
import { colors, ToastHost } from '../components/ui';
import { SyncRunner } from '../components/SyncRunner';
import { today } from '../domain/dates';
import { purgeOldImports } from '../db/imports';
import { postDueRecurrences } from '../db/recurrences';
import { DB_NAME, migrate } from '../db/schema';
import { errorMessage } from '../hooks/useLedger';
import { removeRetiredSettings } from '../db/settings';
import { openLedgerDb } from '../services/ledgerDb';
import { loadReceiptPhotos } from '../services/photos';
import { secureStorage } from '../services/secureStorage';
import { clearExports } from '../services/share';
import { bindSyncState, updateSyncState } from '../services/syncState';
import { setupWeb } from '../services/webSetup';

setupWeb();
// Backup / CSV files from earlier exports are not needed once shared.
clearExports();

// Web: a page opened at a deeper address (Google sign-in returns to /settings/storage) still gets the tabs
// underneath, so its back button works.
export const unstable_settings = Platform.OS === 'web' ? { initialRouteName: '(tabs)' } : undefined;

// Web: the stack's header is drawn by React Navigation, which (unlike the phones' native headers) puts buttons
// flush against the right edge. 8 + HeaderAction's own 8 = the 16 the back arrow has on the left.
const webHeaderRight = Platform.OS === 'web' ? ({ headerRightContainerStyle: { paddingRight: 8 } } as object) : {};

// Defined once, outside the component: SQLiteProvider opens the database again whenever `onInit` changes.
async function initLedger(file: SQLiteDatabase): Promise<void> {
  // Web: work on a copy in memory, stored in the background after each change (services/ledgerDb.web.ts).
  const db = await openLedgerDb(file);
  migrate(db);
  // The passcode was removed (2026-11-07). Settings first, then the PIN: the APK's built-in code (if an
  // update ever falls back to it) must not find the passcode on without a PIN, or it would lock forever.
  removeRetiredSettings(db);
  // The sync state's "what is not in the cloud yet" lives in the books from here on (services/syncState.ts).
  bindSyncState(db);
  secureStorage.deleteItem('ledger_pin');
  // Record repeating transactions that fell due while the app was closed.
  if (postDueRecurrences(db, today()) > 0) updateSyncState({ dirty: true });
  purgeOldImports(db, today());
  // Web: receipt photos are read from browser storage once, so they show on the first screen.
  await loadReceiptPhotos();
  useStartup.setState({ ready: true });
}

/** Opening failed: StartupScreen says so (without this, SQLiteProvider crashes the page into a blank screen). */
function startFailed(e: Error): void {
  useStartup.setState({ error: errorMessage(e) });
}

export default function RootLayout() {
  return (
    <Providers>
      <SQLiteProvider databaseName={DB_NAME} onInit={initLedger} onError={startFailed}>
        <StatusBar style="dark" />
        <DeviceSaveBanner />
        <SyncRunner />
        <Stack
          screenOptions={{
            headerTintColor: colors.ink,
            headerStyle: { backgroundColor: colors.canvas },
            headerTitleStyle: { color: colors.ink },
            headerShadowVisible: false,
            contentStyle: { backgroundColor: colors.canvas },
            headerBackButtonDisplayMode: 'minimal',
            ...webHeaderRight,
          }}
        >
          <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
          <Stack.Screen name="onboarding" options={{ title: 'Welcome', gestureEnabled: false, headerBackVisible: false }} />
          <Stack.Screen name="onboarding/import" options={{ title: 'Import', gestureEnabled: false, headerBackVisible: false }} />
          <Stack.Screen name="transaction/new" options={{ title: 'New', presentation: 'modal' }} />
          <Stack.Screen name="transaction/[id]" options={{ title: 'Transaction' }} />
          <Stack.Screen name="account/[id]" options={{ title: 'Account' }} />
          <Stack.Screen name="account/edit" options={{ title: 'Account', presentation: 'modal' }} />
          <Stack.Screen name="bank/edit" options={{ title: 'Bank', presentation: 'modal' }} />
          <Stack.Screen name="card/pay" options={{ title: 'Pay card', presentation: 'modal' }} />
          <Stack.Screen name="stats/[id]" options={{ title: 'Category' }} />
          <Stack.Screen name="net-worth" options={{ title: 'Net worth' }} />
          <Stack.Screen name="investments" options={{ title: 'Investments' }} />
          <Stack.Screen name="settings/budgets" options={{ title: 'Budget setting' }} />
          <Stack.Screen name="settings/categories" options={{ title: 'Categories' }} />
          <Stack.Screen name="settings/repeat" options={{ title: 'Repeat transaction setting' }} />
          <Stack.Screen name="favorites/index" options={{ title: 'Favourites' }} />
          <Stack.Screen name="favorites/add" options={{ title: 'Add favourites' }} />
          <Stack.Screen name="settings/storage" options={{ title: 'Data storage' }} />
          <Stack.Screen name="settings/storage-log" options={{ title: 'Storage log' }} />
          <Stack.Screen name="data/backup" options={{ title: 'Backup & restore' }} />
          <Stack.Screen name="data/export" options={{ title: 'Export to spreadsheet' }} />
          <Stack.Screen name="import/index" options={{ title: 'Import inbox' }} />
          <Stack.Screen name="import/setup" options={{ title: 'Import transactions' }} />
        </Stack>
      </SQLiteProvider>
      <StartupScreen />
      <ToastHost />
      <AlertHost />
    </Providers>
  );
}
