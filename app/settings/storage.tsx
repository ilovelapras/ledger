import React, { useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { startEmptyBooks } from '../../db/sync';
import { useSync, useSyncStatus } from '../../hooks/useSync';
import { errorMessage, useMutation } from '../../hooks/useLedger';
import { isGoogleConfigured, signInWithGoogle, signOutOfGoogle } from '../../utils/googleAuth';
import { cloudHasBooks, type Resolution } from '../../utils/sync';
import { loadSyncState, updateSyncState, type StorageMode } from '../../utils/syncState';
import { MM } from '../../components/mm/theme';

export default function StorageSettings() {
  const sync = useSync();
  const mutate = useMutation();
  const { busy, error } = useSyncStatus();
  const [state, setState] = useState(loadSyncState);
  const [signingIn, setSigningIn] = useState(false);
  const configured = isGoogleConfigured();
  const refresh = () => setState(loadSyncState());

  /** Choose a Google account (the chooser lets you pick or add a different one) and start syncing to it. */
  const connect = async () => {
    setSigningIn(true);
    try {
      const switching = state.mode === 'gdrive';
      // Switching accounts: first save unsynced changes to the current one, so they are not lost or carried over.
      if (switching && loadSyncState().dirty) {
        const r = await sync();
        // A conflict shows its own "which copy" prompt: settle that first.
        if (r === 'conflict') return;
        if (r !== 'pushed' && r !== 'in-sync') {
          const why = useSyncStatus.getState().error ?? 'Check your connection.';
          if (!(await askSwitchUnsaved(state.email ?? 'Google Drive', why))) return;
        }
      }
      const email = await signInWithGoogle();
      if (!email) return;
      if (email === state.email) {
        updateSyncState({ mode: 'gdrive' });
      } else if (!switching) {
        // First connection: this phone's data goes to the account (or the user picks a copy if it has one).
        updateSyncState({ mode: 'gdrive', email, lastVersion: 0, dirty: true });
      } else {
        // Each account has its own books; the previous account's were saved to it above. Ask which books to use.
        updateSyncState({ mode: 'gdrive', email, lastVersion: 0, dirty: false });
        refresh();
        const choice = await askSwitch(email, await cloudHasBooks());
        if (choice === 'empty') {
          if (mutate((d) => (startEmptyBooks(d), true))) router.replace('/onboarding');
          return;
        }
        await sync(choice);
        refresh();
        return;
      }
      refresh();
      await sync();
      refresh();
    } catch (e) {
      Alert.alert('Google sign-in failed', errorMessage(e));
    } finally {
      setSigningIn(false);
    }
  };

  const useDevice = () => {
    Alert.alert(
      'Store on this device only?',
      'Your data stays on this phone and stops syncing. The copy already in Google Drive is not deleted.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Switch',
          onPress: async () => {
            await signOutOfGoogle();
            updateSyncState({ mode: 'device', email: null, lastVersion: 0, dirty: false });
            refresh();
          },
        },
      ]
    );
  };

  const syncNowPressed = async () => {
    await sync();
    refresh();
  };

  const pick = (mode: StorageMode) => (mode === 'device' ? useDevice() : void connect());
  const onDrive = state.mode === 'gdrive';

  return (
    <ScrollView className="flex-1" style={{ backgroundColor: MM.bg }} contentContainerStyle={{ paddingBottom: 32 }}>
      <Text className="px-4 pb-1 pt-4 text-xs font-semibold uppercase text-gray-500">Where your data is stored</Text>
      <View className="bg-white">
        <Option
          icon="phone-portrait-outline"
          title="On this device"
          sub="Private to this phone. Back up from More → Backup."
          selected={!onDrive}
          onPress={() => (onDrive ? pick('device') : undefined)}
        />
        <Option
          icon="logo-google"
          title="Google Drive"
          sub={onDrive ? `Synced to ${state.email ?? 'your Google account'}` : 'Syncs between your iPhone and Android phones.'}
          selected={onDrive}
          onPress={() => (onDrive ? undefined : pick('gdrive'))}
        />
      </View>

      {!configured ? (
        <Text className="px-4 pt-3 text-xs text-gray-500">
          Google Drive sync is not set up in this version of the app. Until then your data stays on this device.
        </Text>
      ) : null}

      {onDrive ? (
        <>
          <Text className="px-4 pb-1 pt-6 text-xs font-semibold uppercase text-gray-500">Google Drive</Text>
          <View className="bg-white">
            <Row label="Account" value={state.email ?? '—'} />
            <Row label="Last synced" value={state.lastSyncedAt ? new Date(state.lastSyncedAt).toLocaleString() : 'Not yet'} />
            <Action label="Sync now" icon="sync-outline" busy={busy} onPress={syncNowPressed} />
            <Action label="Use a different Google account" icon="swap-horizontal-outline" busy={signingIn} onPress={connect} />
          </View>
          {error ? <Text className="px-4 pt-3 text-xs" style={{ color: MM.expense }}>{`Last sync failed: ${error}`}</Text> : null}
          <Text className="px-4 pt-3 text-xs text-gray-500">
            Your data syncs when you open Ledger and a few seconds after each change. It is saved in a hidden Drive folder that only Ledger can open. Receipt photos stay on the phone they were taken on. Passcode and Face ID settings are per device.
          </Text>
        </>
      ) : null}
    </ScrollView>
  );
}

/** The latest changes could not be saved to the current account (e.g. its storage is full): switch anyway? */
function askSwitchUnsaved(email: string, why: string): Promise<boolean> {
  return new Promise((resolve) =>
    Alert.alert(
      `Couldn't save to ${email}`,
      `${why}\n\nYour latest changes are not in ${email}. You can still switch: to keep them, choose "Copy this phone's data" ` +
        'for the new account, or make a backup first (More → Backup & restore).',
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(false) },
        { text: 'Switch anyway', onPress: () => resolve(true) },
      ],
      { cancelable: false }
    )
  );
}

/** Switching to another account: 'empty' = start new books, 'local' = this phone's books go to the account, 'cloud' = load the account's. */
function askSwitch(email: string, hasBooks: boolean): Promise<'empty' | Resolution> {
  return new Promise((resolve) => {
    const ask = () =>
      hasBooks
        ? Alert.alert(
            'Switch Google account',
            `${email} already has Ledger data.`,
            [
              { text: 'Load its data', onPress: () => resolve('cloud') },
              { text: "Overwrite it with this phone's data", style: 'destructive', onPress: confirmOverwrite },
            ],
            { cancelable: false }
          )
        : Alert.alert(
            'Switch Google account',
            `${email} has no Ledger data yet.`,
            [
              { text: 'Start empty', onPress: () => resolve('empty') },
              { text: "Copy this phone's data", onPress: () => resolve('local') },
            ],
            { cancelable: false }
          );
    const confirmOverwrite = () =>
      Alert.alert(
        'Are you sure?',
        `The data in ${email} is replaced by this phone's data. This cannot be undone.`,
        [
          { text: 'Cancel', style: 'cancel', onPress: ask },
          { text: 'Overwrite', style: 'destructive', onPress: () => resolve('local') },
        ],
        { cancelable: false }
      );
    ask();
  });
}

function Option({ icon, title, sub, selected, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; sub: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className="flex-row items-center border-b border-gray-100 px-4 py-3.5 active:bg-gray-50">
      <Ionicons name={icon} size={22} color="#374151" />
      <View className="ml-3 flex-1">
        <Text className="text-[15px] text-gray-900">{title}</Text>
        <Text className="text-xs text-gray-500">{sub}</Text>
      </View>
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? MM.accent : '#9ca3af'} />
    </Pressable>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center border-b border-gray-100 px-4 py-3.5">
      <Text className="w-28 text-sm text-gray-500">{label}</Text>
      <Text className="flex-1 text-right text-[15px] text-gray-900" numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}

function Action({ label, icon, busy, onPress }: { label: string; icon: React.ComponentProps<typeof Ionicons>['name']; busy: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={busy ? undefined : onPress} className="flex-row items-center border-b border-gray-100 px-4 py-3.5 active:bg-gray-50">
      <Ionicons name={icon} size={20} color="#374151" />
      <Text className="ml-3 flex-1 text-[15px] text-gray-900">{label}</Text>
      {busy ? <ActivityIndicator /> : <Ionicons name="chevron-forward" size={16} color="#9ca3af" />}
    </Pressable>
  );
}
