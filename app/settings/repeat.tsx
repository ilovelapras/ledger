import React from 'react';
import { Alert, Pressable, ScrollView, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { displayDate } from '../../domain/dates';
import { formatMoney, formatOut } from '../../domain/money';
import { FREQ_LABELS } from '../../domain/recurrence';
import { deleteRecurrence, listRecurrences, stopRecurrence } from '../../db/recurrences';
import { useLedgerQuery, useMutation } from '../../hooks/useLedger';
import { EmptyText, HeaderAction } from '../../components/ui';
import { colors } from '../../components/ui/theme';

const KIND = { payment: 'Expense', receipt: 'Income', transfer: 'Transfer' } as const;

export default function RepeatSettings() {
  const rows = useLedgerQuery(listRecurrences, []);
  const mutate = useMutation();

  const manage = (id: number, active: boolean, title: string) =>
    Alert.alert(title, 'Transactions already recorded are kept.', [
      { text: 'Cancel', style: 'cancel' },
      ...(active ? [{ text: 'Stop repeating', onPress: () => mutate((db) => stopRecurrence(db, id)) }] : []),
      { text: 'Delete schedule', style: 'destructive' as const, onPress: () => mutate((db) => deleteRecurrence(db, id)) },
    ]);

  return (
    <ScrollView style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingBottom: 32 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction onPress={() => router.push({ pathname: '/transaction/new', params: { purpose: 'repeat' } })} label="Add repeat transaction" icon="add" size={26} />
          ),
        }}
      />
      {rows.map((r) => {
        const title = r.description || KIND[r.kind];
        return (
          <Pressable key={r.id} onPress={() => manage(r.id, !!r.active, title)} className="border-b border-hairline bg-surface px-4 py-3 active:bg-surface-2">
            <View className="flex-row items-center justify-between">
              <Text className={`text-[15px] ${r.active ? 'text-ink' : 'text-muted'}`}>{title}</Text>
              <Text className="text-[15px]" style={{ color: r.kind === 'receipt' ? colors.income : r.kind === 'payment' ? colors.expense : colors.transfer }}>
                {r.amountMinor == null ? r.amount : (r.kind === 'payment' ? formatOut : formatMoney)(r.amountMinor, r.currency, { code: false, parens: false })}
              </Text>
            </View>
            <Text className="mt-0.5 text-xs text-muted">
              {`${KIND[r.kind]} · ${FREQ_LABELS[r.freq]} · from ${displayDate(r.start_date)}${r.end_date ? ` to ${displayDate(r.end_date)}` : ''}`}
            </Text>
            <Text className="text-xs" style={{ color: r.next_date ? colors.income : colors.muted }}>
              {r.next_date ? `Next: ${displayDate(r.next_date)}` : 'Stopped'}
            </Text>
          </Pressable>
        );
      })}
      {rows.length === 0 ? (
        <EmptyText className="px-8 py-12">
          No repeating transactions. Tap + to add one (e.g. rent every month), or set Repeat when adding an entry. Each one is recorded automatically on its dates when you open the app.
        </EmptyText>
      ) : null}
    </ScrollView>
  );
}
