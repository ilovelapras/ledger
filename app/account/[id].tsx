import React, { useMemo, useState } from 'react';
import { FlatList, Pressable, ScrollView, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format, parseISO } from 'date-fns';
import { displayDate, today } from '../../domain/dates';
import { investmentBrand } from '../../domain/banks';
import { toDecimalString, formatMoney } from '../../domain/money';
import { periodContaining, shiftPeriod } from '../../domain/periods';
import { getAccount } from '../../db/accounts';
import { getBank } from '../../db/banks';
import { getAccountLedger } from '../../db/reports';
import { getCardStatus, isBankGroup, listCurrencyRows, moneyAccountBalances } from '../../db/moneyAccounts';
import { categoryLabel, listTxRows } from '../../db/stats';
import { groupInfo } from '../../domain/accountGroups';
import { useLedgerQuery, usePeriodPrefs, useSettings } from '../../hooks/useLedger';
import { Amount, PeriodHeader, ScopeTag } from '../../components/mm/Common';
import { EmptyText } from '../../components/ui';
import { colors } from '../../components/ui/theme';

/**
 * Params: id (any money account; a bank account or one of its currencies), cur (currency to show first).
 * A bank account shows one currency at a time, each with its own running balance.
 */
export default function AccountScreen() {
  const { id, cur } = useLocalSearchParams<{ id: string; cur?: string }>();
  const prefs = usePeriodPrefs();
  const { baseCurrency } = useSettings();
  const [anchor, setAnchor] = useState(today());
  const insets = useSafeAreaInsets();
  const period = periodContaining('month', anchor, prefs);

  const bank = useLedgerQuery(
    (db) => {
      const a = getAccount(db, Number(id));
      if (!a || !isBankGroup(a.grp)) return null;
      const header = a.is_placeholder ? a : a.parent_id != null ? getAccount(db, a.parent_id) : null;
      if (!header) return null;
      const rows = listCurrencyRows(db, header.id);
      const balances = new Map(moneyAccountBalances(db, today()).map((b) => [b.account.id, b]));
      return {
        header,
        bankName: header.bank_id != null ? getBank(db, header.bank_id)?.name ?? null : null,
        rows: rows.map((r) => ({ account: r, native: balances.get(r.id)?.native ?? 0, base: balances.get(r.id)?.base ?? 0 })),
        start: a.is_placeholder ? null : a.currency,
      };
    },
    [id]
  );
  const [picked, setPicked] = useState<string | null>(cur ?? null);
  const selected = bank ? bank.rows.find((r) => r.account.currency === (picked ?? bank.start)) ?? bank.rows[0] : null;
  const accountId = bank ? selected?.account.id ?? -1 : Number(id);

  const data = useLedgerQuery(
    (db) => ({
      ledger: getAccountLedger(db, accountId, period.from, period.to),
      now: getAccountLedger(db, accountId, today(), today()),
      card: getCardStatus(db, accountId, today()),
      rows: listTxRows(db, { from: period.from, to: period.to, accountId }),
    }),
    [accountId, period.from, period.to]
  );
  const rowById = useMemo(() => new Map(data.rows.map((r) => [r.id, r])), [data.rows]);
  const l = data.ledger;
  if (!l || !data.now) return <Text className="p-6 text-muted">Account not found.</Text>;
  const a = l.account;
  const ccy = a.currency;
  // Liabilities read as negative, like Money Manager.
  const sign = a.type === 'liability' ? -1 : 1;
  const balanceNow = sign * data.now.closingNative;
  const lines = [...l.lines].reverse();
  const card = data.card;
  const isCard = groupInfo(a.grp).hasStatement;
  const multi = !!bank && bank.rows.length > 1;
  const editId = bank ? bank.header.id : a.id;
  const total = bank ? bank.rows.reduce((s, r) => s + r.base, 0) : 0;

  return (
    <View className="flex-1" style={{ backgroundColor: colors.canvas }}>
      <Stack.Screen
        options={{
          title: bank ? bank.header.name : a.name,
          headerRight: () => (
            <Pressable onPress={() => router.push({ pathname: '/account/edit', params: { id: String(editId) } })} hitSlop={10}>
              <Text className="text-base font-medium" style={{ color: colors.brand }}>
                Edit
              </Text>
            </Pressable>
          ),
        }}
      />
      <FlatList
        data={lines}
        keyExtractor={(x) => String(x.entry_id)}
        contentContainerStyle={{ paddingBottom: 96 + insets.bottom }}
        ListHeaderComponent={
          <>
            <View className="bg-surface px-4 py-4">
              <Text className="text-xs text-muted">
                {[bank?.bankName, investmentBrand(a.brand)?.name, groupInfo(a.grp).label, ccy !== baseCurrency || multi ? ccy : null].filter(Boolean).join(' · ')}
              </Text>
              <Amount value={balanceNow} currency={ccy} tone={balanceNow < 0 ? 'expense' : 'income'} className="text-3xl font-bold" />
              {ccy !== baseCurrency ? (
                <Text className="text-sm text-muted">{formatMoney(sign * data.now.closingBase, baseCurrency, { parens: false })}</Text>
              ) : null}
              {a.maturity_date ? <Text className="mt-1 text-sm text-muted">{`Matures ${displayDate(a.maturity_date)}`}</Text> : null}
              {multi ? (
                <>
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-3" contentContainerStyle={{ gap: 8 }}>
                    {bank!.rows.map((r) => {
                      const on = r.account.id === accountId;
                      return (
                        <Pressable
                          key={r.account.id}
                          onPress={() => setPicked(r.account.currency)}
                          className="rounded-lg border px-3 py-2"
                          style={{ borderColor: on ? colors.brand : colors.line, backgroundColor: on ? `${colors.brand}12` : '#fff' }}
                          accessibilityRole="tab"
                          accessibilityState={{ selected: on }}
                        >
                          <Text className="text-xs font-semibold" style={{ color: on ? colors.brand : colors.muted }}>
                            {r.account.currency}
                          </Text>
                          <Text className="text-sm text-ink" style={{ fontVariant: ['tabular-nums'] }}>
                            {formatMoney(r.native, r.account.currency, { code: false, parens: false })}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                  <Text className="mt-2 text-xs text-muted">{`All currencies ≈ ${formatMoney(total, baseCurrency, { parens: false })}`}</Text>
                </>
              ) : null}
              {card ? (
                <View className="mt-3 rounded-lg bg-surface-2 p-3">
                  <Row label="Balance payable" value={formatMoney(card.payable, ccy, { code: false })} strong />
                  <Row label="Outstanding balance" value={formatMoney(card.outstanding, ccy, { code: false })} />
                  <Row label="Last statement" value={displayDate(card.lastClose)} />
                  {card.dueDate ? <Row label="Payment due" value={displayDate(card.dueDate)} /> : null}
                </View>
              ) : isCard ? (
                <Text className="mt-2 text-xs text-muted">Set a statement day in Edit to see what's payable.</Text>
              ) : null}
            </View>
            <PeriodHeader period={period} onShift={(n) => setAnchor(shiftPeriod(period, n, prefs).from)} />
            <View className="flex-row border-y border-line bg-surface px-4 py-2">
              <Text className="flex-1 text-xs text-muted">{`Opening ${formatMoney(sign * l.openingNative, ccy, { code: false, parens: false })}`}</Text>
              <Text className="text-xs text-muted">{`Closing ${formatMoney(sign * l.closingNative, ccy, { code: false, parens: false })}`}</Text>
            </View>
          </>
        }
        renderItem={({ item: x }) => {
          const r = rowById.get(x.transaction_id);
          const signed = sign * x.nativeAmount;
          return (
            <Pressable
              onPress={() => router.push(`/transaction/${x.transaction_id}`)}
              className="flex-row items-center border-b border-hairline bg-surface px-4 py-2.5 active:bg-surface-2"
            >
              <View className="w-12">
                <Text className="text-base font-semibold text-ink">{format(parseISO(x.date), 'd')}</Text>
                <Text className="text-xs text-muted">{format(parseISO(x.date), 'EEE')}</Text>
              </View>
              <View className="mr-2 flex-1">
                <Text numberOfLines={1} className="text-[15px] text-ink">
                  {x.description || (r ? categoryLabel(r) : x.reference)}
                </Text>
                <View className="flex-row items-center gap-1">
                  <Text numberOfLines={1} className="flex-shrink text-xs text-muted">
                    {r ? (r.kind === 'transfer' ? `${r.account_name} → ${r.category_name ?? ''}` : `${r.category_icon ?? ''} ${r.category_name ?? ''}`) : x.reference}
                  </Text>
                  {r?.kind === 'payment' ? <ScopeTag scope={r.scope} /> : null}
                </View>
              </View>
              <View className="items-end">
                <Amount value={signed} currency={ccy} tone={signed < 0 ? 'expense' : 'income'} className="text-[15px]" />
                <Text className="text-xs text-muted" style={{ fontVariant: ['tabular-nums'] }}>
                  {formatMoney(sign * x.nativeBalance, ccy, { code: false, parens: false })}
                </Text>
              </View>
            </Pressable>
          );
        }}
        ListEmptyComponent={<EmptyText>No transactions this month.</EmptyText>}
      />
      {isCard ? (
        <Pressable
          onPress={() => router.push({ pathname: '/card/pay', params: { id: String(a.id), from: period.from, to: period.to } })}
          accessibilityLabel={`Pay ${a.name}`}
          className="absolute left-5 h-14 w-14 items-center justify-center rounded-full"
          style={{ bottom: 24 + insets.bottom, backgroundColor: colors.income, elevation: 6 }}
        >
          <Text className="text-base font-bold text-white">Pay</Text>
        </Pressable>
      ) : null}
      {groupInfo(a.grp).isPerson && balanceNow !== 0 ? (
        <Pressable
          onPress={() =>
            router.push({
              pathname: '/transaction/new',
              // They owe you: they pay you back. You owe them: a transfer from your account to them.
              params:
                balanceNow > 0
                  ? { mode: 'receipt', income: 'payback', fromId: String(a.id), amount: toDecimalString(balanceNow, ccy) }
                  : { mode: 'transfer', toId: String(a.id), amount: toDecimalString(-balanceNow, ccy) },
            })
          }
          accessibilityLabel={balanceNow > 0 ? `${a.name} paid you back` : `Pay ${a.name} back`}
          className="absolute left-5 h-14 flex-row items-center justify-center rounded-full px-5"
          style={{ bottom: 24 + insets.bottom, backgroundColor: colors.income, elevation: 6 }}
        >
          <Text className="text-base font-bold text-white">Settle up</Text>
        </Pressable>
      ) : null}
      <Pressable
        onPress={() => router.push({ pathname: '/transaction/new', params: { accountId: String(a.id) } })}
        accessibilityLabel="Add transaction"
        className="absolute right-5 h-14 w-14 items-center justify-center rounded-full"
        style={{ bottom: 24 + insets.bottom, backgroundColor: colors.brand, elevation: 6 }}
      >
        <Ionicons name="add" size={30} color={colors.onBrand} />
      </Pressable>
    </View>
  );
}

function Row({ label, value, strong }: { label: string; value: string; strong?: boolean }) {
  return (
    <View className="flex-row justify-between py-0.5">
      <Text className={`text-sm ${strong ? 'font-semibold text-ink' : 'text-muted'}`}>{label}</Text>
      <Text className={`text-sm ${strong ? 'font-semibold' : ''}`} style={{ color: strong ? colors.expense : colors.ink2, fontVariant: ['tabular-nums'] }}>
        {value}
      </Text>
    </View>
  );
}
