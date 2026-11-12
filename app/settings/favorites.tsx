import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format, parseISO } from 'date-fns';
import { listStarred } from '../../db/favorites';
import { useLedgerQuery, useSettings } from '../../hooks/useLedger';
import { TxListItem } from '../../components/mm/Common';
import { EmptyText } from '../../components/ui';
import { colors } from '../../components/ui/theme';

/** Favourites: transactions the user starred on their page, newest first, to find them again. */
export default function Favorites() {
  const rows = useLedgerQuery(listStarred, []);
  const { baseCurrency } = useSettings();

  return (
    <ScrollView style={{ backgroundColor: colors.canvas }} contentContainerStyle={{ paddingBottom: 32 }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push('/settings/favorites-add')} hitSlop={10} className="px-2" accessibilityLabel="Add favourites">
              <Ionicons name="add" size={26} color={colors.ink} />
            </Pressable>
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
