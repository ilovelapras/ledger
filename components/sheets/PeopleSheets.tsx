import React, { useState } from 'react';
import { Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { formatMoney, parseMoney, toDecimalString } from '../../domain/money';
import { equalShare, myShare, type SplitShare } from '../../domain/split';
import { addPerson, listPeople, type Person } from '../../db/people';
import { useLedgerQuery, useMutation, useSettings } from '../../hooks/useLedger';
import { EmptyText } from '../ui';
import { colors } from '../ui/theme';
import { BottomSheet } from './BottomSheet';

/** "owes you $75" / "you owe $20" / "settled". */
export function owesLabel(p: Pick<Person, 'balance' | 'currency'>): { text: string; color: string } {
  if (p.balance > 0) return { text: `owes you ${formatMoney(p.balance, p.currency)}`, color: colors.income };
  if (p.balance < 0) return { text: `you owe ${formatMoney(-p.balance, p.currency)}`, color: colors.expense };
  return { text: 'settled', color: colors.muted };
}

/** Name box + Add: creates the person (or finds one with that name) and hands back their id. */
function AddPerson({ currency, onAdded }: { currency: string; onAdded: (id: number) => void }) {
  const mutate = useMutation();
  const [name, setName] = useState('');
  const add = () => {
    if (!name.trim()) return;
    const id = mutate((d) => addPerson(d, name, currency));
    if (id != null) {
      setName('');
      onAdded(id);
    }
  };
  return (
    <View className="flex-row items-center border-b border-hairline px-4 py-2">
      <Ionicons name="person-add-outline" size={18} color={colors.muted} />
      <TextInput
        value={name}
        onChangeText={setName}
        onSubmitEditing={add}
        placeholder="Add someone (name)"
        placeholderTextColor={colors.faint}
        className="mx-3 flex-1 py-1.5 text-base text-ink"
      />
      <Pressable onPress={add} disabled={!name.trim()} hitSlop={8}>
        <Text className="font-semibold" style={{ color: name.trim() ? colors.brandText : colors.lineStrong }}>
          Add
        </Text>
      </Pressable>
    </View>
  );
}

/** Pick who sent the money (Paid back by …). */
export function PersonSheet({ visible, onClose, onPick }: { visible: boolean; onClose: () => void; onPick: (p: Person) => void }) {
  const people = useLedgerQuery(listPeople, []);
  const { baseCurrency } = useSettings();
  return (
    <BottomSheet visible={visible} title="Paid back by" onClose={onClose}>
      <ScrollView keyboardShouldPersistTaps="handled">
        <AddPerson
          currency={baseCurrency}
          onAdded={(id) => onPick({ id, name: '', currency: baseCurrency, balance: 0 })}
        />
        {people.map((p) => {
          const owes = owesLabel(p);
          return (
            <Pressable key={p.id} onPress={() => onPick(p)} className="flex-row items-center justify-between border-b border-hairline px-4 py-3.5 active:bg-surface-2">
              <Text className="text-base text-ink">{p.name}</Text>
              <Text className="text-sm" style={{ color: owes.color }}>
                {owes.text}
              </Text>
            </Pressable>
          );
        })}
        {people.length === 0 ? <EmptyText className="px-6 py-6">Add the friend who paid you back.</EmptyText> : null}
      </ScrollView>
    </BottomSheet>
  );
}

/**
 * Split the bill: tick the friends who share it and what each owes (or split equally with you).
 * Their shares go to what they owe you; only your share counts as spending.
 */
export function SplitSheet({
  visible,
  total,
  currency,
  splits,
  onClose,
  onChange,
}: {
  visible: boolean;
  /** The bill, in minor units of `currency`. */
  total: number;
  currency: string;
  splits: SplitShare[];
  onClose: () => void;
  onChange: (splits: SplitShare[]) => void;
}) {
  const people = useLedgerQuery(listPeople, []);
  const [shares, setShares] = useState<Map<number, string>>(new Map());
  // Start from the saved splits each time the sheet opens (state adjusted during render, not in an effect).
  const [wasVisible, setWasVisible] = useState(false);
  if (visible !== wasVisible) {
    setWasVisible(visible);
    if (visible) setShares(new Map(splits.map((s) => [s.personId, s.amount])));
  }

  const list: SplitShare[] = [...shares].map(([personId, amount]) => ({ personId, amount }));
  const mine = myShare(total, list, currency);
  const invalid = list.some((s) => s.amount.trim() && parseMoney(s.amount, currency) == null);

  const toggle = (id: number) =>
    setShares((cur) => {
      const next = new Map(cur);
      if (!next.delete(id)) next.set(id, '');
      return next;
    });
  const equally = () => {
    const each = toDecimalString(equalShare(total, shares.size), currency);
    setShares(new Map([...shares.keys()].map((id) => [id, each])));
  };

  return (
    <BottomSheet
      visible={visible}
      title={`Split ${formatMoney(total, currency)}`}
      onClose={onClose}
      right={
        <Pressable
          onPress={() => {
            onChange(list);
            onClose();
          }}
          disabled={invalid || mine < 0}
          hitSlop={10}
        >
          <Text className="font-semibold" style={{ color: invalid || mine < 0 ? colors.lineStrong : colors.brandText }}>
            Done
          </Text>
        </Pressable>
      }
    >
      <ScrollView keyboardShouldPersistTaps="handled">
        <AddPerson currency={currency} onAdded={(id) => setShares((cur) => new Map(cur).set(id, ''))} />
        {people.map((p) => {
          const on = shares.has(p.id);
          return (
            <View key={p.id} className="flex-row items-center border-b border-hairline px-4 py-2.5">
              <Pressable onPress={() => toggle(p.id)} className="flex-1 flex-row items-center" accessibilityRole="checkbox" accessibilityState={{ checked: on }}>
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? colors.brandText : colors.muted} />
                <Text className="ml-3 text-base text-ink">{p.name}</Text>
              </Pressable>
              {on ? (
                <TextInput
                  value={shares.get(p.id)}
                  onChangeText={(t) => setShares((cur) => new Map(cur).set(p.id, t))}
                  keyboardType="decimal-pad"
                  placeholder="0.00"
                  placeholderTextColor={colors.faint}
                  className="w-28 rounded border border-line px-2 py-1 text-right text-base text-ink"
                />
              ) : null}
            </View>
          );
        })}
        {people.length === 0 ? <EmptyText className="px-6 py-4">Add the friends who share this bill.</EmptyText> : null}
        <View className="flex-row items-center justify-between px-4 py-3">
          <Pressable onPress={equally} disabled={!shares.size} hitSlop={6}>
            <Text className="text-sm font-medium" style={{ color: shares.size ? colors.brandText : colors.lineStrong }}>
              {shares.size ? `Split equally (${shares.size + 1} people)` : 'Split equally'}
            </Text>
          </Pressable>
          <Text className="text-sm" style={{ color: mine < 0 ? colors.expense : colors.ink2 }}>
            {mine < 0 ? 'Shares are more than the bill' : `Your share ${formatMoney(mine, currency)}`}
          </Text>
        </View>
        <Text className="px-4 pb-3 text-xs text-muted">Only your share counts as spending; the rest is what they owe you.</Text>
      </ScrollView>
    </BottomSheet>
  );
}
