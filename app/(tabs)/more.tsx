import React, { useCallback, useState } from 'react';
import { Alert, Platform, ScrollView, Text, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { CURRENCIES } from '../../domain/money';
import { resetAll } from '../../db/backup';
import { migrate } from '../../db/schema';
import { hasEntries, setBaseCurrency, setSetting } from '../../db/settings';
import { useLedgerQuery, useMutation, useSettings } from '../../hooks/useLedger';
import { checkForUpdate as fetchUpdate, restartApp, updatesEnabled, versionLabel } from '../../services/appUpdates';
import { loadSyncState } from '../../services/syncState';
import { ListItem, SectionLabel } from '../../components/ui';
import { colors } from '../../components/ui/theme';
import { ChoiceSheet } from '../../components/sheets/ChoiceSheet';

export default function More() {
  const mutate = useMutation();
  const s = useSettings();
  // A SecureStore read: once, then again whenever the tab comes back into view (Data storage may have changed it).
  const [sync, setSync] = useState(loadSyncState);
  useFocusEffect(useCallback(() => setSync(loadSyncState()), []));
  const storageLabel = sync.mode === 'gdrive' ? sync.email ?? 'Google Drive' : 'This device';
  const locked = useLedgerQuery(hasEntries, []);
  const [sheet, setSheet] = useState<'currency' | 'monthStart' | 'weekStart' | null>(null);

  const [checking, setChecking] = useState(false);

  const checkForUpdate = async () => {
    if (checking) return;
    if (!updatesEnabled()) {
      Alert.alert('Updates', 'Updates are not available in this build (e.g. Expo Go or a development server).');
      return;
    }
    setChecking(true);
    try {
      if ((await fetchUpdate()) === 'up-to-date') {
        Alert.alert('Up to date', 'You have the latest version.');
        return;
      }
      Alert.alert('Update ready', 'Restart Ledger to use it.', [
        { text: 'Later', style: 'cancel' },
        { text: 'Restart', onPress: restartApp },
      ]);
    } catch (e) {
      Alert.alert('Could not check for updates', e instanceof Error ? e.message : String(e));
    } finally {
      setChecking(false);
    }
  };

  // On Google Drive the erased (empty) books are synced too, replacing the copy there and on your other phone.
  const drive = sync.mode === 'gdrive' ? ` It also erases the copy in ${sync.email ?? 'Google Drive'}.` : '';
  const reset = () =>
    Alert.alert('Erase everything?', `All accounts, transactions and settings are deleted.${drive} Make a backup first.`, [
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
    <ScrollView style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingBottom: 40 }}>
      <Section title="Settings">
        <ListItem icon="pricetags-outline" label="Expense categories" onPress={() => router.push({ pathname: '/settings/categories', params: { type: 'expense' } })} />
        <ListItem icon="cash-outline" label="Income categories" onPress={() => router.push({ pathname: '/settings/categories', params: { type: 'income' } })} />
        <ListItem icon="pie-chart-outline" label="Budget setting" onPress={() => router.push('/settings/budgets')} />
        <ListItem icon="repeat-outline" label="Repeat transaction setting" onPress={() => router.push('/settings/repeat')} />
        <ListItem icon="star-outline" label="Favourites" onPress={() => router.push('/favorites')} />
      </Section>

      <Section title="Preferences">
        <ListItem
          icon="globe-outline"
          label="Main currency"
          value={s.baseCurrency}
          onPress={() =>
            locked
              ? Alert.alert('Main currency', 'It is fixed once transactions exist. Accounts can still use other currencies (sub-currencies).')
              : setSheet('currency')
          }
        />
        <ListItem icon="calendar-outline" label="Month starts on" value={ordinal(s.monthStartDay)} onPress={() => setSheet('monthStart')} />
        <ListItem icon="today-outline" label="Week starts on" value={s.weekStart === 1 ? 'Monday' : 'Sunday'} onPress={() => setSheet('weekStart')} />
      </Section>

      <Section title="Data">
        <ListItem icon="cloud-outline" label="Data storage" value={storageLabel} onPress={() => router.push('/settings/storage')} />
        <ListItem icon="save-outline" label="Backup & restore" onPress={() => router.push('/data/backup')} />
        <ListItem
          icon="grid-outline"
          label="Export to spreadsheet"
          sub="Transactions for Excel or Google Sheets"
          onPress={() => router.push('/data/export')}
        />
      </Section>
      <Text className="px-6 pt-2 text-xs text-muted">
        {Platform.OS === 'web'
          ? "Your data stays in this app's storage on this device. Back up regularly: removing Ledger from the home screen can erase it."
          : 'Your data stays on this phone. Back up regularly: reinstalling a sideloaded app can erase it.'}
      </Text>
      <Section title="App">
        <ListItem icon="refresh-outline" label="Check for updates" value={checking ? 'Checking…' : undefined} onPress={checkForUpdate} />
      </Section>
      {/* Kept apart from Export, at the bottom, so it is never tapped by mistake. */}
      <Section title="Erase">
        <ListItem icon="trash-outline" label="Erase all data" danger onPress={reset} />
      </Section>
      <Text className="mt-6 text-center text-xs text-muted">{versionLabel()}</Text>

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

function ordinal(n: number): string {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${s}`;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="mt-4">
      <SectionLabel className="px-4 pb-1">{title}</SectionLabel>
      <View className="bg-surface">{children}</View>
    </View>
  );
}
