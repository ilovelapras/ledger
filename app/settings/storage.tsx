import React, { useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { displayDateTime } from '../../domain/dates';
import { Ionicons } from '@expo/vector-icons';
import { useGoogleConnect } from '../../hooks/useGoogleConnect';
import { useSync, useSyncStatus } from '../../hooks/useSync';
import { isGoogleConfigured, signOutOfGoogle } from '../../services/googleAuth';
import { loadSyncState, updateSyncState, type StorageMode } from '../../services/syncState';
import { ListItem, SectionLabel } from '../../components/ui';
import { colors } from '../../components/ui/theme';

export default function StorageSettings() {
  const sync = useSync();
  const { busy, error } = useSyncStatus();
  const [state, setState] = useState(loadSyncState);
  const configured = isGoogleConfigured();
  const refresh = () => setState(loadSyncState());
  /** Choose a Google account (the chooser lets you pick or add a different one) and start syncing to it. */
  const { connect, resumeRedirect, signingIn } = useGoogleConnect(refresh);
  // Web: Google sends the user back to this screen after signing in.
  useEffect(() => void resumeRedirect(), []); // eslint-disable-line react-hooks/exhaustive-deps

  const switchToDevice = () => {
    Alert.alert(
      'Store on this device only?',
      'Your data stays on this device and stops syncing. The copy already in Google Drive is not deleted.',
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

  const pick = (mode: StorageMode) => (mode === 'device' ? switchToDevice() : void connect());
  const onDrive = state.mode === 'gdrive';

  return (
    <ScrollView className="flex-1" style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingBottom: 32 }}>
      <SectionLabel>Where your data is stored</SectionLabel>
      <View className="bg-surface">
        <Option
          icon="phone-portrait-outline"
          title="On this device"
          sub="Private to this device. Back up from More → Backup & restore."
          selected={!onDrive}
          onPress={() => (onDrive ? pick('device') : undefined)}
        />
        <Option
          icon="logo-google"
          title="Google Drive"
          sub={onDrive ? `Synced to ${state.email ?? 'your Google account'}` : 'Syncs between your iPhone and Android phones.'}
          selected={onDrive}
          onPress={() => (onDrive || signingIn ? undefined : pick('gdrive'))}
        />
      </View>
      {signingIn && !onDrive ? (
        <View className="flex-row items-center px-4 pt-3">
          <ActivityIndicator size="small" />
          <Text className="ml-2 text-xs text-muted">Signing in to Google…</Text>
        </View>
      ) : null}

      {!configured ? (
        <Text className="px-4 pt-3 text-xs text-muted">
          Google Drive sync is not set up in this version of the app. Until then your data stays on this device.
        </Text>
      ) : null}

      {onDrive ? (
        <>
          <SectionLabel className="px-4 pb-1 pt-6">Google Drive</SectionLabel>
          <View className="bg-surface">
            <Row label="Account" value={state.email ?? '—'} />
            <Row label="Last synced" value={state.lastSyncedAt ? displayDateTime(state.lastSyncedAt) : 'Not yet'} />
            <ListItem label="Sync now" icon="sync-outline" busy={busy} onPress={syncNowPressed} />
            <ListItem label="Use a different Google account" icon="swap-horizontal-outline" busy={signingIn} onPress={connect} />
          </View>
          {error ? <Text className="px-4 pt-3 text-xs" style={{ color: colors.expense }}>{`Last sync failed: ${error}`}</Text> : null}
          <Text className="px-4 pt-3 text-xs text-muted">
            Your data syncs when you open Ledger and a few seconds after each change. It is saved in a hidden Drive folder that only Ledger can open. Receipt photos stay on the phone they were taken on.
          </Text>
        </>
      ) : null}
    </ScrollView>
  );
}

function Option({ icon, title, sub, selected, onPress }: { icon: React.ComponentProps<typeof Ionicons>['name']; title: string; sub: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable onPress={onPress} className="flex-row items-center border-b border-hairline px-4 py-3.5 active:bg-surface-2">
      <Ionicons name={icon} size={22} color={colors.ink2} />
      <View className="ml-3 flex-1">
        <Text className="text-[15px] text-ink">{title}</Text>
        <Text className="text-xs text-muted">{sub}</Text>
      </View>
      <Ionicons name={selected ? 'radio-button-on' : 'radio-button-off'} size={22} color={selected ? colors.brand : colors.faint} />
    </Pressable>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View className="flex-row items-center border-b border-hairline px-4 py-3.5">
      <Text className="w-28 text-sm text-muted">{label}</Text>
      <Text className="flex-1 text-right text-[15px] text-ink" numberOfLines={1}>
        {value}
      </Text>
    </View>
  );
}
