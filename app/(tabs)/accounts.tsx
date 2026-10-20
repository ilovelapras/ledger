import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format, parseISO } from 'date-fns';
import { dayBefore, displayDate, today } from '../../domain/dates';
import { paymentDueAfter } from '../../domain/card';
import { formatMoney } from '../../domain/money';
import { getCardStatus, moneyAccountBalances, type MoneyAccountBalance } from '../../db/moneyAccounts';
import { ACCOUNT_GROUPS, BANK_LINKED_GROUPS, groupInfo, OPTIONAL_BANK_GROUPS } from '../../db/seed';
import { useLedgerQuery, useSettings } from '../../hooks/useLedger';
import { Amount } from '../../components/mm/Common';
import { MM } from '../../components/mm/theme';

export default function Accounts() {
  const { baseCurrency } = useSettings();
  const t = today();
  const data = useLedgerQuery(
    (db) => {
      const balances = moneyAccountBalances(db, t);
      const cards = new Map(balances.filter((b) => b.account.grp === 'card').map((b) => [b.account.id, getCardStatus(db, b.account.id, t)]));
      return { balances, cards };
    },
    [t]
  );

  const { groups, assets, liabilities, linked } = useMemo(() => {
    let assets = 0;
    let liabilities = 0;
    const ids = new Set(data.balances.map((b) => b.account.id));
    // Cards and bank-linked investments also appear in their own groups below; here they are indexed by bank for the
    // dropdown under it. They are listed only: the bank's own balance never includes a card's bill or an investment.
    const linked = new Map<number, MoneyAccountBalance[]>();
    const byGroup = new Map<string, MoneyAccountBalance[]>();
    for (const b of data.balances) {
      // A debit card repeats its bank's balance, so it must not be counted twice.
      if (b.account.include_in_totals && b.mirrorOf == null) {
        if (b.account.type === 'asset') assets += b.base;
        else liabilities += b.base;
      }
      const grp = b.account.grp ?? '';
      const bank = BANK_LINKED_GROUPS.includes(grp) || OPTIONAL_BANK_GROUPS.includes(grp) ? b.account.payment_account_id : null;
      if (bank != null && ids.has(bank)) linked.set(bank, [...(linked.get(bank) ?? []), b]);
      const key = groupInfo(b.account.grp).key;
      byGroup.set(key, [...(byGroup.get(key) ?? []), b]);
    }
    const groups = ACCOUNT_GROUPS.filter((g) => byGroup.has(g.key)).map((g) => ({ group: g, items: byGroup.get(g.key)! }));
    return { groups, assets, liabilities, linked };
  }, [data.balances]);

  const [open, setOpen] = useState<Set<number>>(new Set());
  const toggle = (id: number) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const row = (b: MoneyAccountBalance, icon: string, nested: boolean) => {
    const under = nested ? [] : linked.get(b.account.id) ?? [];
    // A debit card's money is the bank's, so its balance is never shown next to the card.
    const hideAmount = b.account.grp === 'debit_card';
    const card = data.cards.get(b.account.id);
    const foreign = b.account.currency !== baseCurrency;
    const shown = b.account.type === 'liability' ? -b.native : b.native;
    // Between the name and the amount: a credit card's next due date, or an investment's maturity date.
    const due = b.account.grp === 'card' ? card?.dueDate ?? (b.account.payment_day ? paymentDueAfter(dayBefore(t), b.account.payment_day) : null) : null;
    const middle = due ? `Due ${format(parseISO(due), 'd MMM')}` : b.account.maturity_date ? `Matures ${displayDate(b.account.maturity_date)}` : null;
    return (
      <Pressable
        key={b.account.id}
        onPress={() => router.push(`/account/${b.mirrorOf ?? b.account.id}`)}
        onLongPress={() => router.push({ pathname: '/account/edit', params: { id: String(b.account.id) } })}
        className={`flex-row items-center border-b border-gray-100 bg-white py-3 pr-4 active:bg-gray-50 ${nested ? 'pl-10' : 'pl-4'}`}
      >
        <Text className="mr-3 text-xl">{b.account.icon ?? icon}</Text>
        <View className="flex-1">
          <Text className="text-[15px] text-gray-900">{b.account.name}</Text>
          {card ? (
            <Text className="text-xs text-gray-500">
              {`Payable ${formatMoney(card.payable, b.account.currency, { code: false })}`}
            </Text>
          ) : !b.account.include_in_totals ? (
            <Text className="text-xs text-gray-400">Not in totals</Text>
          ) : null}
        </View>
        {middle ? <Text className="mx-3 text-xs text-gray-500">{middle}</Text> : null}
        {under.length ? (
          <Pressable
            onPress={() => toggle(b.account.id)}
            hitSlop={8}
            className="mr-3 flex-row items-center rounded-full bg-gray-100 px-2.5 py-1"
            accessibilityLabel={`${linkedLabel(under)} under ${b.account.name}`}
          >
            <Text className="mr-1 text-xs text-gray-600">{`${linkedLabel(under)} (${under.length})`}</Text>
            <Ionicons name={open.has(b.account.id) ? 'chevron-up' : 'chevron-down'} size={14} color="#6b7280" />
          </Pressable>
        ) : null}
        {hideAmount ? null : (
          <View className="items-end">
            <Amount value={shown} currency={b.account.currency} tone={shown < 0 ? 'expense' : 'income'} className="text-[15px]" />
            {foreign ? <Text className="text-[11px] text-gray-400">{`${b.account.currency} · ${formatMoney(b.base, baseCurrency, { parens: false })}`}</Text> : null}
          </View>
        )}
      </Pressable>
    );
  };

  return (
    <View className="flex-1" style={{ backgroundColor: MM.bg }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push('/account/edit')} hitSlop={10} className="px-4" accessibilityLabel="Add account">
              <Ionicons name="add" size={26} color="#111827" />
            </Pressable>
          ),
        }}
      />
      <View className="flex-row border-b border-gray-200 bg-white py-3">
        <Head label="Assets" value={assets} color={MM.income} currency={baseCurrency} />
        <Head label="Liabilities" value={liabilities} color={MM.expense} currency={baseCurrency} />
        <Head label="Total" value={assets - liabilities} color="#111827" currency={baseCurrency} />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        {groups.map(({ group, items }) => {
          const sum = items.reduce((s, b) => s + b.base, 0);
          return (
            <View key={group.key} className="mt-2">
              <View className="flex-row items-center justify-between px-4 py-2">
                <Text className="text-sm font-semibold text-gray-600">{group.label}</Text>
                {group.key === 'debit_card' ? null : (
                  <Text className="text-sm" style={{ color: group.type === 'liability' ? MM.expense : MM.income, fontVariant: ['tabular-nums'] }}>
                    {formatMoney(group.type === 'liability' ? -sum : sum, baseCurrency, { code: false, parens: false })}
                  </Text>
                )}
              </View>
              {items.map((b) => (
                <React.Fragment key={b.account.id}>
                  {row(b, group.icon, false)}
                  {open.has(b.account.id) ? (linked.get(b.account.id) ?? []).map((c) => row(c, groupInfo(c.account.grp).icon, true)) : null}
                </React.Fragment>
              ))}
            </View>
          );
        })}
        {groups.length === 0 ? <Text className="py-12 text-center text-sm text-gray-500">No accounts yet. Tap + to add one.</Text> : null}
        <Text className="px-4 pt-4 text-center text-xs text-gray-400">Hold an account to edit it</Text>
      </ScrollView>
    </View>
  );
}

/** Dropdown label for what is linked to a bank: "Cards", "Investments", or "Linked" when both. */
function linkedLabel(items: MoneyAccountBalance[]): string {
  const investments = items.filter((b) => OPTIONAL_BANK_GROUPS.includes(b.account.grp ?? '')).length;
  if (investments === 0) return 'Cards';
  return investments === items.length ? 'Investments' : 'Linked';
}

function Head({ label, value, color, currency }: { label: string; value: number; color: string; currency: string }) {
  return (
    <View className="flex-1 items-center">
      <Text className="text-xs text-gray-500">{label}</Text>
      <Text className="text-base font-semibold" style={{ color, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
        {formatMoney(value, currency, { code: false, parens: false })}
      </Text>
    </View>
  );
}
