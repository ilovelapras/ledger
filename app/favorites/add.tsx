import React, { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { format, parseISO } from 'date-fns';
import { setStarred } from '../../db/favorites';
import { listTxRows } from '../../db/stats';
import { useLedgerQuery, useMutation, useSettings } from '../../hooks/useLedger';
import { EmptyText } from '../../components/ui';
import { colors } from '../../components/ui/theme';
import { TxListItem } from '../../components/transactions/TxListItem';

/** Favourites → +: pick past transactions to star (newest first, searchable); tap again to unstar. */
export default function AddFavorites() {
  const [query, setQuery] = useState('');
  const rows = useLedgerQuery((db) => listTxRows(db, { from: '0000-01-01', to: '9999-12-31', search: query, limit: 200 }), [query]);
  const { baseCurrency } = useSettings();
  const mutate = useMutation();
  const toggle = (id: number, starred: boolean) => mutate((db) => setStarred(db, id, !starred));

  return (
    <View style={{ flex: 1, backgroundColor: colors.canvas }}>
      <View className="border-b border-hairline bg-surface px-4 py-2">
        <TextInput
          value={query}
          onChangeText={setQuery}
          placeholder="Search note, description, category or account"
          placeholderTextColor={colors.faint}
          clearButtonMode="while-editing"
          className="rounded-lg bg-surface-3 px-3 py-2 text-base text-ink"
        />
        <Text className="pt-1.5 text-xs text-muted">Tap a transaction to add it to your favourites (★). Tap again to remove it.</Text>
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }} keyboardShouldPersistTaps="handled">
        {rows.map((r, i) => (
          <View key={r.id}>
            {i === 0 || rows[i - 1].date !== r.date ? (
              <Text className="px-4 pb-1 pt-3 text-xs font-semibold text-muted">{format(parseISO(r.date), 'EEE d MMM yyyy')}</Text>
            ) : null}
            <View className="flex-row items-center border-b border-hairline bg-surface">
              <View style={{ flex: 1 }}>
                <TxListItem row={r} baseCurrency={baseCurrency} showScope onPress={() => toggle(r.id, !!r.starred)} />
              </View>
              <Pressable
                onPress={() => toggle(r.id, !!r.starred)}
                hitSlop={8}
                className="px-3"
                accessibilityLabel={r.starred ? 'Remove from favourites' : 'Add to favourites'}
              >
                <Ionicons name={r.starred ? 'star' : 'star-outline'} size={22} color={r.starred ? colors.star : colors.faint} />
              </Pressable>
            </View>
          </View>
        ))}
        {rows.length === 0 ? (
          <EmptyText className="px-8 py-12">{query.trim() ? 'No transactions match.' : 'No transactions yet.'}</EmptyText>
        ) : null}
      </ScrollView>
    </View>
  );
}
