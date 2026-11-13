import React, { useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import * as DocumentPicker from 'expo-document-picker';
import { today } from '../../domain/dates';
import { exportBackup, parseBackupFile, restoreBackupOnDevice } from '../../db/backup';
import { errorMessage, useDb, useMutation } from '../../hooks/useLedger';
import { readPickedText } from '../../services/readPicked';
import { shareTextFile } from '../../services/share';
import { loadSyncState } from '../../services/syncState';
import { ListItem } from '../../components/ui';
import { colors } from '../../components/ui/theme';

/** Manual backups: a JSON file the user saves (Files / iCloud Drive / Google Drive app) and can restore later. */
export default function BackupSettings() {
  const db = useDb();
  const mutate = useMutation();
  const [busy, setBusy] = useState<'backup' | 'restore' | null>(null);
  const sync = loadSyncState();

  const backup = async () => {
    setBusy('backup');
    try {
      await shareTextFile(`ledger-backup-${today()}.json`, JSON.stringify(exportBackup(db)), 'json');
    } finally {
      setBusy(null);
    }
  };

  const restore = async () => {
    const picked = await DocumentPicker.getDocumentAsync({ type: ['application/json', 'public.json', '*/*'], copyToCacheDirectory: true });
    if (picked.canceled || !picked.assets?.[0]) return;
    const name = picked.assets[0].name;
    setBusy('restore');
    let data: unknown;
    try {
      data = parseBackupFile(await readPickedText(picked.assets[0].uri));
    } catch (e) {
      Alert.alert('Restore failed', `Could not read "${name}": ${errorMessage(e)}`);
      return;
    } finally {
      setBusy(null);
    }
    const drive = sync.mode === 'gdrive' ? ` It also replaces the copy in ${sync.email ?? 'Google Drive'}.` : '';
    Alert.alert('Replace all data?', `Everything in the app is replaced by "${name}".${drive} Photos are not part of backups.`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Replace',
        style: 'destructive',
        onPress: () => {
          if (mutate((d) => (restoreBackupOnDevice(d, data), true), 'Restore failed')) Alert.alert('Restored', 'Your backup has been restored.');
        },
      },
    ]);
  };

  return (
    <ScrollView className="flex-1" style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingBottom: 32 }}>
      <View className="mt-4 bg-surface">
        <ListItem iconSize={22} label="Back up now" sub="Save a backup file to Files, iCloud Drive or Google Drive" icon="cloud-upload-outline" busy={busy === 'backup'} onPress={backup} />
        <ListItem iconSize={22} label="Restore from a backup file" sub="Replaces all data in the app" icon="cloud-download-outline" busy={busy === 'restore'} onPress={restore} />
      </View>
      <Text className="px-4 pt-3 text-xs text-muted">
        A backup holds all your accounts, transactions, categories, budgets, repeats and settings. Receipt photos are not included.
        Back up regularly, especially before reinstalling the app or switching phones.
      </Text>
    </ScrollView>
  );
}
