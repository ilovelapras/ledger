import React, { useMemo, useState } from 'react';
import { Alert, Image, Modal, Pressable, ScrollView, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { KIND_LABELS } from '../../domain/accounting';
import { displayDate } from '../../domain/dates';
import { formatMoney } from '../../domain/money';
import { isStarred, setStarred } from '../../db/favorites';
import { buildFormContext } from '../../db/formContext';
import { getTransaction, restoreTransaction, voidTransaction } from '../../db/transactions';
import { SYSTEM_CODES } from '../../db/seed';
import { useDb, useLedgerQuery, useMutation, useSettings } from '../../hooks/useLedger';
import { transactionEntryValues } from '../../db/entryForm';
import { HeaderAction, showToast } from '../../components/ui';
import { colors } from '../../components/ui/theme';
import { EntryForm } from '../../components/entry/EntryForm';

export default function TransactionScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const txId = Number(id);
  const db = useDb();
  const mutate = useMutation();
  const { baseCurrency } = useSettings();
  const [photo, setPhoto] = useState<string | null>(null);
  const starred = useLedgerQuery((d) => isStarred(d, txId), [txId]);

  // Loaded once: the form owns the values while editing.
  const loaded = useMemo(() => {
    const tx = getTransaction(db, txId);
    if (!tx) return null;
    return { tx, values: transactionEntryValues(tx, buildFormContext(db)) };
  }, [db, txId]);

  if (!loaded || loaded.tx.status === 'void') {
    return (
      <View className="flex-1 items-center justify-center bg-surface">
        <Text className="text-muted">This transaction was deleted.</Text>
      </View>
    );
  }
  const { tx, values } = loaded;

  const remove = () =>
    Alert.alert('Delete transaction?', 'It is removed from all balances and lists. A record is kept in the audit trail.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          if (!mutate((d) => (voidTransaction(d, txId, 'Deleted'), true), 'Could not delete')) return;
          router.back();
          // Delete is a soft delete, so it can be undone from the bar the list shows next.
          showToast('Transaction deleted', { label: 'Undo', onPress: () => mutate((d) => restoreTransaction(d, txId), 'Could not undo') });
        },
      },
    ]);

  // Favourites: star the transaction itself so it can be found again under More → Favourites.
  const toggleStar = () => mutate((d) => setStarred(d, txId, !starred));

  const header = (
    <Stack.Screen
      options={{
        title: values ? (values.mode === 'receipt' ? 'Income' : values.mode === 'payment' ? 'Expense' : 'Transfer') : KIND_LABELS[tx.kind],
        headerRight: () => (
          <View className="flex-row items-center">
            <HeaderAction
              onPress={toggleStar}
              label={starred ? 'Remove from favourites' : 'Add to favourites'}
              icon={starred ? 'star' : 'star-outline'}
              size={22}
              color={starred ? colors.star : colors.ink}
            />
            {values ? (
              <HeaderAction
                onPress={() => router.push({ pathname: '/transaction/new', params: { copy: String(txId) } })}
                label="Copy"
                icon="copy-outline"
                size={21}
              />
            ) : null}
            <HeaderAction onPress={remove} label="Delete" icon="trash-outline" size={21} color={colors.danger} />
          </View>
        ),
      }}
    />
  );

  return (
    <>
      {header}
      {values ? (
        <EntryForm initial={values} editId={txId} onSaved={() => router.back()} onOpenPhoto={setPhoto} />
      ) : (
        // Entered as a multi-line journal (e.g. imported from the earlier version): show it, allow delete.
        <ScrollView className="flex-1 bg-surface" contentContainerStyle={{ padding: 16 }}>
          <Text className="text-sm text-muted">{`${displayDate(tx.date)} · ${tx.reference}`}</Text>
          <Text className="mt-1 text-lg font-semibold text-ink">{tx.description || KIND_LABELS[tx.kind]}</Text>
          <Text className="mt-3 text-sm text-muted">
            {tx.entries.some((e) => e.account_code === SYSTEM_CODES.investmentGains)
              ? "An investment's market gain or loss, worked out from its value that day. It is kept out of income and spending. It can only be viewed or deleted here."
              : 'This entry has several lines, so it can only be viewed or deleted here.'}
          </Text>
          {tx.entries.map((e) => (
            <View key={e.id} className="mt-2 flex-row justify-between border-b border-hairline py-2">
              <Text className="text-sm text-ink">{e.account_name}</Text>
              <Text className="text-sm" style={{ color: e.debit ? colors.expense : colors.income }}>
                {`${e.debit ? 'Dr' : 'Cr'} ${formatMoney(e.debit || e.credit, baseCurrency)}`}
              </Text>
            </View>
          ))}
        </ScrollView>
      )}
      <Modal visible={!!photo} transparent animationType="fade" onRequestClose={() => setPhoto(null)}>
        <Pressable className="flex-1 items-center justify-center bg-black" onPress={() => setPhoto(null)}>
          {photo ? <Image source={{ uri: photo }} style={{ width: '100%', height: '80%' }} resizeMode="contain" /> : null}
        </Pressable>
      </Modal>
    </>
  );
}
