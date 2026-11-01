import React, { useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';
import Constants from 'expo-constants';
import * as Updates from 'expo-updates';
import { CURRENCIES } from '../../domain/money';
import { resetAll } from '../../db/backup';
import { isCaptureOn } from '../../db/capture';
import { countPending } from '../../db/imports';
import { availableCapture } from '../../utils/capture';
import { migrate } from '../../db/schema';
import { hasEntries, setBaseCurrency, setSetting } from '../../db/settings';
import { useDb, useLedgerQuery, useMutation, useSettings } from '../../hooks/useLedger';
import { ChoiceSheet } from '../../components/mm/Sheets';
import { MM } from '../../components/mm/theme';
import { loadSyncState } from '../../utils/syncState';

type IconName = ComponentProps<typeof Ionicons>['name'];

export default function More() {
  const db = useDb();
  const mutate = useMutation();
  const s = useSettings();
  const sync = loadSyncState();
  const storageLabel = sync.mode === 'gdrive' ? sync.email ?? 'Google Drive' : 'This device';
  const locked = useLedgerQuery(hasEntries, []);
  const toReview = useLedgerQuery(countPending, []);
  const captureOn = useLedgerQuery((d) => availableCapture().filter((f) => isCaptureOn(d, f.key)).length, []);
  const [sheet, setSheet] = useState<'currency' | 'monthStart' | 'weekStart' | null>(null);

  const [checking, setChecking] = useState(false);

  const checkForUpdate = async () => {
    if (checking) return;
    if (!Updates.isEnabled) {
      Alert.alert('Updates', 'Updates are not available in this build (e.g. Expo Go).');
      return;
    }
    setChecking(true);
    try {
      if (!(await Updates.checkForUpdateAsync()).isAvailable) {
        Alert.alert('Up to date', 'You have the latest version.');
        return;
      }
      await Updates.fetchUpdateAsync();
      Alert.alert('Update ready', 'Restart Ledger to use it.', [
        { text: 'Later', style: 'cancel' },
        { text: 'Restart', onPress: () => void Updates.reloadAsync() },
      ]);
    } catch (e) {
      Alert.alert('Could not check for updates', e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  };

  const reset = () =>
    Alert.alert('Erase everything?', 'All accounts, transactions and settings are deleted. Make a backup first.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Erase',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Are you sure?', 'This cannot be undone.', [
            { text: 'Cancel', style: 'cancel' },
            {
              text: 'Erase all data',
              style: 'destructive',
              onPress: () => {
                if (mutate((d) => (resetAll(d), migrate(d), true))) router.replace('/onboarding');
              },
            },
          ]),
      },
    ]);

  return (
    <ScrollView style={{ backgroundColor: MM.bg }} contentContainerStyle={{ paddingBottom: 40 }}>
      <Section title="Settings">
        <Item icon="pricetags-outline" label="Expense categories" onPress={() => router.push({ pathname: '/settings/categories', params: { type: 'expense' } })} />
        <Item icon="cash-outline" label="Income categories" onPress={() => router.push({ pathname: '/settings/categories', params: { type: 'income' } })} />
        <Item icon="pie-chart-outline" label="Budget setting" onPress={() => router.push('/settings/budgets')} />
        <Item icon="repeat-outline" label="Repeat transaction setting" onPress={() => router.push('/settings/repeat')} />
        <Item icon="star-outline" label="Favourites" onPress={() => router.push('/settings/favorites')} />
      </Section>

      <Section title="Preferences">
        <Item
          icon="globe-outline"
          label="Main currency"
          value={s.baseCurrency}
          onPress={() =>
            locked
              ? Alert.alert('Main currency', 'It is fixed once transactions exist. Accounts can still use other currencies (sub-currencies).')
              : setSheet('currency')
          }
        />
        <Item icon="calendar-outline" label="Month starts on" value={ordinal(s.monthStartDay)} onPress={() => setSheet('monthStart')} />
        <Item icon="today-outline" label="Week starts on" value={s.weekStart === 1 ? 'Monday' : 'Sunday'} onPress={() => setSheet('weekStart')} />
        <Item icon="lock-closed-outline" label="Passcode" value={s.passcodeEnabled ? 'On' : 'Off'} onPress={() => router.push('/settings/passcode')} />
      </Section>

      <Section title="Data">
        <Item icon="cloud-outline" label="Data storage" value={storageLabel} onPress={() => router.push('/settings/storage')} />
        <Item
          icon="file-tray-full-outline"
          label="Import transactions"
          sub="Bank alerts and messages, checked by you before they're added"
          value={toReview ? `${toReview} to review` : captureOn ? `${captureOn} on` : 'Off'}
          onPress={() => router.push('/import/setup')}
        />
        <Item icon="save-outline" label="Backup & restore" onPress={() => router.push('/settings/backup')} />
        <Item
          icon="grid-outline"
          label="Export to spreadsheet"
          sub="Transactions for Excel or Google Sheets"
          onPress={() => router.push('/settings/export')}
        />
        <Item icon="trash-outline" label="Erase all data" danger onPress={reset} />
      </Section>
      <Text className="px-6 pt-2 text-xs text-gray-500">
        Your data stays on this phone. Back up regularly: reinstalling a sideloaded app can erase it.
      </Text>
      {Platform.OS !== 'web' && (
        <Section title="App">
          <Item icon="refresh-outline" label="Check for updates" value={checking ? 'Checking…' : undefined} onPress={checkForUpdate} />
        </Section>
      )}
      <Text className="mt-6 text-center text-xs text-gray-400">{versionLabel()}</Text>

      <ChoiceSheet
        visible={sheet === 'currency'}
        title="Main currency"
        value={s.baseCurrency}
        options={CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` }))}
        onClose={() => setSheet(null)}
        onPick={(c) => {
          mutate((d) => setBaseCurrency(d, c));
          setSheet(null);
        }}
      />
      <ChoiceSheet
        visible={sheet === 'monthStart'}
        title="Month starts on"
        value={s.monthStartDay}
        options={Array.from({ length: 28 }, (_, i) => ({
          value: i + 1,
          label: ordinal(i + 1),
          sub: i === 0 ? 'Calendar month' : `e.g. ${ordinal(i + 1)} of one month to the ${ordinal(i)} of the next`,
        }))}
        onClose={() => setSheet(null)}
        onPick={(n) => {
          mutate((d) => setSetting(d, 'month_start_day', String(n)));
          setSheet(null);
        }}
      />
      <ChoiceSheet
        visible={sheet === 'weekStart'}
        title="Week starts on"
        value={s.weekStart}
        options={[
          { value: 0, label: 'Sunday' },
          { value: 1, label: 'Monday' },
        ]}
        onClose={() => setSheet(null)}
        onPick={(n) => {
          mutate((d) => setSetting(d, 'week_start', String(n)));
          setSheet(null);
        }}
      />
    </ScrollView>
  );
}

/** "Ledger 1.1.0 · update 23 Oct 2026", or "· built-in" while the APK's own code runs. */
function versionLabel(): string {
  const base = `Ledger ${Constants.expoConfig?.version ?? ''}`;
  if (Platform.OS === 'web' || !Updates.isEnabled) return base;
  if (Updates.isEmbeddedLaunch || !Updates.createdAt) return `${base} · built-in`;
  const d = Updates.createdAt;
  return `${base} · update ${d.getDate()} ${d.toLocaleString('en', { month: 'short' })} ${d.getFullYear()}`;
}

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${s}`;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="mt-4">
      <Text className="px-4 pb-1 text-xs font-semibold uppercase text-gray-500">{title}</Text>
      <View className="bg-white">{children}</View>
    </View>
  );
}

function Item({ icon, label, sub, value, onPress, danger }: { icon: IconName; label: string; sub?: string; value?: string; onPress: () => void; danger?: boolean }) {
  return (
    <Pressable onPress={onPress} className="flex-row items-center border-b border-gray-100 px-4 py-3.5 active:bg-gray-50">
      <Ionicons name={icon} size={20} color={danger ? MM.expense : '#374151'} />
      <View className="ml-3 flex-1">
        <Text className="text-[15px]" style={{ color: danger ? MM.expense : '#111827' }}>
          {label}
        </Text>
        {sub ? <Text className="text-xs text-gray-500">{sub}</Text> : null}
      </View>
      {value ? <Text className="mr-1 text-sm text-gray-500">{value}</Text> : null}
      <Ionicons name="chevron-forward" size={16} color="#9ca3af" />
    </Pressable>
  );
}
