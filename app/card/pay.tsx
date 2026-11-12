import React, { useMemo, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format, parseISO } from 'date-fns';
import { displayDate, today } from '../../domain/dates';
import { formatMoney, toDecimalString } from '../../domain/money';
import { getAccount } from '../../db/accounts';
import { getCardStatus, postingAccount } from '../../db/moneyAccounts';
import { listTxRows } from '../../db/stats';
import { useDb } from '../../hooks/useLedger';
import { EntryForm } from '../../components/mm/EntryForm';
import { newEntryValues } from '../../components/mm/entryValues';
import { categoryLabel } from '../../components/mm/Common';
import { colors } from '../../components/ui/theme';

/**
 * Pay a credit card from the bank account it belongs to: a transfer (the spending was already recorded as expenses
 * when charged to the card). The card's expenses in the period are listed to tick off; the amount is their total.
 * Params: id (card), from / to (the period shown on the card's page).
 */
export default function PayCard() {
  const p = useLocalSearchParams<{ id: string; from?: string; to?: string }>();
  const db = useDb();
  const setup = useMemo(() => {
    const card = getAccount(db, Number(p.id));
    if (!card) return null;
    const bank = card.payment_account_id != null ? postingAccount(db, card.payment_account_id, card.currency) : null;
    const from = p.from ?? today().slice(0, 8) + '01';
    const to = p.to ?? today();
    const charges = listTxRows(db, { from, to, accountId: card.id }).filter((r) => r.kind === 'payment' && r.account_id === card.id);
    return { card, bank, from, to, charges, status: getCardStatus(db, card.id, today()) };
    // Read once when the screen opens.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const [picked, setPicked] = useState<Set<number>>(() => new Set(setup?.charges.map((c) => c.id)));
  const [open, setOpen] = useState(true);

  const initial = useMemo(() => {
    const v = newEntryValues('transfer', today(), setup?.bank?.id ?? null);
    v.toId = setup?.card.id ?? null;
    v.description = setup ? `${setup.card.name} payment` : '';
    return v;
  }, [setup]);
  if (!setup) return <Text className="p-6 text-muted">Card not found.</Text>;

  const { card, bank, charges } = setup;
  const ccy = card.currency;
  const total = charges.filter((c) => picked.has(c.id)).reduce((s, c) => s + c.native_amount, 0);
  // The amount is what reaches the card: "sent" when the bank account pays in the card's currency, else "received".
  const field = bank && bank.currency !== ccy ? 'received' : 'sent';
  const toggle = (id: number) =>
    setPicked((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const all = picked.size === charges.length;

  const header = (
    <View className="border-b border-hairline bg-surface-2">
      <Pressable onPress={() => setOpen((o) => !o)} className="flex-row items-center px-4 py-3" accessibilityState={{ expanded: open }}>
        <View className="flex-1">
          <Text className="text-sm font-semibold text-ink">{`Expenses on this card · ${displayDate(setup.from)} – ${displayDate(setup.to)}`}</Text>
          <Text className="text-xs text-muted">
            {charges.length ? `${picked.size} of ${charges.length} selected · ${formatMoney(total, ccy)}` : 'No expenses on this card in this period'}
          </Text>
        </View>
        {charges.length ? <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.muted} /> : null}
      </Pressable>
      {open && charges.length ? (
        <>
          <Pressable
            onPress={() => setPicked(all ? new Set() : new Set(charges.map((c) => c.id)))}
            className="flex-row items-center px-4 pb-2"
            hitSlop={4}
          >
            <Text className="text-xs font-medium" style={{ color: colors.brand }}>
              {all ? 'Select none' : 'Select all'}
            </Text>
          </Pressable>
          {charges.map((c) => {
            const on = picked.has(c.id);
            return (
              <Pressable
                key={c.id}
                onPress={() => toggle(c.id)}
                className="flex-row items-center border-t border-hairline bg-surface px-4 py-2.5 active:bg-surface-2"
                accessibilityRole="checkbox"
                accessibilityState={{ checked: on }}
              >
                <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? colors.brand : colors.muted} />
                <Text className="ml-3 w-12 text-xs text-muted">{format(parseISO(c.date), 'd MMM')}</Text>
                <View className="mr-2 flex-1">
                  <Text numberOfLines={1} className="text-sm text-ink">
                    {`${c.category_icon ?? ''} ${categoryLabel(c)}${c.parent_category_name ? ` › ${c.category_name}` : ''}`}
                  </Text>
                  {c.description ? (
                    <Text numberOfLines={1} className="text-xs text-muted">
                      {c.description}
                    </Text>
                  ) : null}
                </View>
                <Text className="text-sm" style={{ color: colors.expense, fontVariant: ['tabular-nums'] }}>
                  {formatMoney(c.native_amount, ccy, { code: false })}
                </Text>
              </Pressable>
            );
          })}
        </>
      ) : null}
      {setup.status ? (
        <Text className="px-4 py-2 text-xs text-muted">
          {`Statement balance payable ${formatMoney(setup.status.payable, ccy)} · outstanding ${formatMoney(setup.status.outstanding, ccy)}`}
        </Text>
      ) : null}
      {!bank ? <Text className="px-4 pb-2 text-xs" style={{ color: colors.expense }}>This card has no bank account: choose where the money comes from.</Text> : null}
    </View>
  );

  return (
    <EntryForm
      initial={initial}
      lockMode
      title={`Pay ${card.name}`}
      header={header}
      externalAmount={{ field, text: total > 0 ? toDecimalString(total, ccy) : '' }}
      onSaved={() => router.back()}
    />
  );
}
