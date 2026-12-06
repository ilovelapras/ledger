import React, { useEffect, useState } from 'react';
import { Alert, ScrollView, Text, View } from 'react-native';
import { Stack } from 'expo-router';
import { EmptyText, HeaderAction } from '../../components/ui';
import { colors } from '../../components/ui/theme';
import { errorMessage } from '../../hooks/useLedger';
import { shareTextFile } from '../../services/share';
import { readStorageLog, type StorageLogEntry } from '../../services/storageLog';

/** Where an entry survived: L = localStorage only, I = IndexedDB only, LI = both. */
const WHERE = { local: 'L', idb: 'I', both: 'LI' } as const;

function line(e: StorageLogEntry): string {
  const time = new Date(e.at).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit' });
  return `${time} [${e.page}] ${e.event}${e.details ? ` ${JSON.stringify(e.details)}` : ''} (${WHERE[e.foundIn ?? 'both']})`;
}

/**
 * Web: the storage log (services/storageLog.web.ts), newest first, with Share to send it. A diagnostic for changes
 * that went missing after the app was closed; it holds counts and versions, not amounts or notes.
 */
export default function StorageLog() {
  const [log, setLog] = useState<StorageLogEntry[] | null>(null);
  useEffect(() => {
    void readStorageLog().then(setLog, () => setLog([]));
  }, []);

  const share = async () => {
    try {
      const all = await readStorageLog();
      await shareTextFile('ledger-storage-log.json', JSON.stringify({ at: new Date().toISOString(), entries: all }, null, 1), 'json');
    } catch (e) {
      Alert.alert('Could not share the log', errorMessage(e));
    }
  };

  return (
    <ScrollView className="flex-1" style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
      <Stack.Screen options={{ headerRight: () => <HeaderAction text="Share" onPress={() => void share()} /> }} />
      <Text className="pb-3 text-xs text-muted">
        What Ledger did to store your data on this device and in Google Drive, newest first. It holds counts and
        version numbers only, no amounts or notes. (L) / (I) / (LI): found in localStorage, IndexedDB or both.
      </Text>
      {log == null ? null : log.length === 0 ? (
        <EmptyText>Nothing recorded yet.</EmptyText>
      ) : (
        <View>
          {[...log].reverse().map((e) => (
            <Text
              key={e.id}
              selectable
              className={`border-b border-hairline py-1.5 text-[11px] ${/OLDER|failed/.test(e.event) ? 'text-danger' : 'text-ink'}`}
              style={{ fontFamily: 'monospace' }}
            >
              {line(e)}
            </Text>
          ))}
        </View>
      )}
    </ScrollView>
  );
}
