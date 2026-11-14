import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { format, parseISO } from 'date-fns';
import { listStarred } from '../../db/favorites';
import { useLedgerQuery, useSettings } from '../../hooks/useLedger';
import { EmptyText, HeaderAction } from '../../components/ui';
import { colors } from '../../components/ui/theme';
import { TxListItem } from '../../components/transactions/TxListItem';

/** Favourites: transactions the user starred on their page, newest first, to find them again. */
export default function Favorites() {
  const rows = useLedgerQuery(listStarred, []);
  const { baseCurrency } = useSettings();

  return (
    <ScrollView style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingBottom: 32 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction onPress={() => router.push('/favorites/add')} label="Add favourites" icon="add" size={26} />
          ),
        }}
      />
      {rows.map((r, i) => (
        <View key={r.id}>
          {i === 0 || rows[i - 1].date !== r.date ? (
            <Text className="px-4 pb-1 pt-3 text-xs font-semibold text-muted">{format(parseISO(r.date), 'EEE d MMM yyyy')}</Text>
          ) : null}
          <TxListItem row={r} baseCurrency={baseCurrency} showScope onPress={() => router.push(`/transaction/${r.id}`)} />
        </View>
      ))}
      {rows.length === 0 ? (
        <EmptyText className="px-8 py-12">
          No favourites yet. Tap + to pick transactions to keep here, or tap the ☆ at the top right of any transaction.
        </EmptyText>
      ) : null}
    </ScrollView>
  );
}
