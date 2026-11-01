import React from 'react';
import { ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { format, parseISO } from 'date-fns';
import { listStarred } from '../../db/favorites';
import { useLedgerQuery, useSettings } from '../../hooks/useLedger';
import { TxListItem } from '../../components/mm/Common';
import { MM } from '../../components/mm/theme';

/** Favourites: transactions the user starred on their page, newest first, to find them again. */
export default function Favorites() {
  const rows = useLedgerQuery(listStarred, []);
  const { baseCurrency } = useSettings();

  return (
    <ScrollView style={{ backgroundColor: MM.bg }} contentContainerStyle={{ paddingBottom: 32 }}>
      {rows.map((r, i) => (
        <View key={r.id}>
          {i === 0 || rows[i - 1].date !== r.date ? (
            <Text className="px-4 pb-1 pt-3 text-xs font-semibold text-gray-500">{format(parseISO(r.date), 'EEE d MMM yyyy')}</Text>
          ) : null}
          <TxListItem row={r} baseCurrency={baseCurrency} showScope onPress={() => router.push(`/transaction/${r.id}`)} />
        </View>
      ))}
      {rows.length === 0 ? (
        <Text className="px-8 py-12 text-center text-sm text-gray-500">
          No favourites yet. Open any transaction and tap the ☆ at the top right to keep it here.
        </Text>
      ) : null}
    </ScrollView>
  );
}
