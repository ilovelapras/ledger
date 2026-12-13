import React, { useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, Stack } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { format, parseISO } from 'date-fns';
import { dayBefore, displayDate, today } from '../../domain/dates';
import { paymentDueAfter } from '../../domain/card';
import { formatMoney } from '../../domain/money';
import { listBanks, type Bank } from '../../db/banks';
import { accountsView, type BankAccountView } from '../../db/accountsView';
import { getCardStatus, listBankAccounts, moneyAccountBalances, type MoneyAccountBalance } from '../../db/moneyAccounts';
import { groupInfo } from '../../domain/accountGroups';
import { useLedgerQuery, useSettings } from '../../hooks/useLedger';
import { Amount, Chip, HeaderAction, TotalsBar } from '../../components/ui';
import { colors } from '../../components/ui/theme';
import { AccountIcon, BankLogo } from '../../components/accounts/AccountIcon';
import { ChoiceSheet } from '../../components/sheets/ChoiceSheet';
import { owesLabel } from '../../components/sheets/PeopleSheets';
import { InvestmentsSwitch } from '../../components/accounts/InvestmentsSwitch';

export default function Accounts() {
  const { baseCurrency, includeInvestments } = useSettings();
  const t = today();
  const data = useLedgerQuery(
    (db) => {
      const balances = moneyAccountBalances(db, t);
      const cards = new Map(balances.filter((b) => groupInfo(b.account.grp).hasStatement).map((b) => [b.account.id, getCardStatus(db, b.account.id, t)]));
      return { balances, cards, headers: listBankAccounts(db), banks: listBanks(db) };
    },
    [t]
  );

  const view = useMemo(() => accountsView(data.balances, data.headers, data.banks, { investments: includeInvestments }), [data, includeInvestments]);
  const hasInvestments = data.balances.some((b) => b.account.grp === 'investments');
  /** Listed but left out of the totals: by the account's own setting, or investments while they are switched off. */
  const notCounted = (b: MoneyAccountBalance) => !b.account.include_in_totals || (!includeInvestments && b.account.grp === 'investments');

  const [closed, setClosed] = useState<Set<number>>(new Set());
  const toggle = (id: number) =>
    setClosed((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const [addTo, setAddTo] = useState<{ bank: Bank; first: number | null } | null>(null);

  const addAccount = (params: Record<string, string>) => router.push({ pathname: '/account/edit', params });

  const linkedChip = (id: number, name: string) => {
    const under = view.linked.get(id) ?? [];
    if (!under.length) return null;
    return (
      <Pressable
        onPress={() => toggle(id)}
        hitSlop={8}
        className="mr-3 flex-row items-center rounded-full bg-surface-3 px-2.5 py-1"
        accessibilityLabel={`${linkedLabel(under)} under ${name}`}
      >
        <Text className="mr-1 text-xs text-muted">{`${linkedLabel(under)} (${under.length})`}</Text>
        <Ionicons name={closed.has(id) ? 'chevron-down' : 'chevron-up'} size={14} color={colors.muted} />
      </Pressable>
    );
  };

  /** Cash, card, loan, investment…: one account, one currency. */
  const row = (b: MoneyAccountBalance, nested: boolean) => {
    // A debit card's money is the bank's, so its balance is never shown next to the card.
    const hideAmount = groupInfo(b.account.grp).mirrorsBank;
    const card = data.cards.get(b.account.id);
    const foreign = b.account.currency !== baseCurrency;
    const shown = b.account.type === 'liability' ? -b.native : b.native;
    // Between the name and the amount: a credit card's next due date, or an investment's maturity date.
    const due = groupInfo(b.account.grp).hasStatement ? card?.dueDate ?? (b.account.payment_day ? paymentDueAfter(dayBefore(t), b.account.payment_day) : null) : null;
    const middle = due ? `Due ${format(parseISO(due), 'd MMM')}` : b.account.maturity_date ? `Matures ${displayDate(b.account.maturity_date)}` : null;
    const status = card
      ? `Payable ${formatMoney(card.payable, b.account.currency, { code: false })}`
      : hideAmount
        ? 'Debit card'
        : groupInfo(b.account.grp).isPerson
          ? owesLabel({ balance: b.native, currency: b.account.currency }).text
          : notCounted(b)
            ? 'Not in totals'
            : null;
    // Read out as one line: name, status, date, balance (with "owed" for a liability, so it doesn't rely on colour).
    const spoken = [
      b.account.name,
      status,
      middle,
      hideAmount ? null : `${formatMoney(shown, b.account.currency, { parens: false })}${b.account.type === 'liability' && shown < 0 ? ' owed' : ''}`,
    ]
      .filter(Boolean)
      .join(', ');
    return (
      <Pressable
        key={b.account.id}
        onPress={() => router.push(`/account/${b.mirrorOf ?? b.account.id}`)}
        onLongPress={() => router.push({ pathname: '/account/edit', params: { id: String(b.account.id) } })}
        accessibilityRole="button"
        accessibilityLabel={spoken}
        accessibilityHint="Opens the account. Hold to edit it."
        className={`flex-row items-center border-b border-hairline bg-surface py-3 pr-4 active:bg-surface-2 ${nested ? 'pl-12' : 'pl-4'}`}
      >
        <View className="mr-3">
          <AccountIcon account={b.account} size={nested ? 22 : 26} />
        </View>
        <View className="flex-1">
          <Text className="text-[15px] text-ink">{b.account.name}</Text>
          {card ? (
            <Text className="text-xs text-muted">{`Payable ${formatMoney(card.payable, b.account.currency, { code: false })}`}</Text>
          ) : hideAmount ? (
            <Text className="text-xs text-muted">Debit card</Text>
          ) : groupInfo(b.account.grp).isPerson ? (
            <Text className="text-xs" style={{ color: owesLabel({ balance: b.native, currency: b.account.currency }).color }}>
              {owesLabel({ balance: b.native, currency: b.account.currency }).text}
            </Text>
          ) : notCounted(b) ? (
            <Text className="text-xs text-muted">Not in totals</Text>
          ) : null}
        </View>
        {middle ? <Text className="mx-3 text-xs text-muted">{middle}</Text> : null}
        {nested ? null : linkedChip(b.account.id, b.account.name)}
        {hideAmount ? null : (
          <View className="items-end">
            <Amount value={shown} currency={b.account.currency} tone={shown < 0 ? 'expense' : 'income'} className="text-[15px]" />
            {foreign ? <Text className="text-xs text-muted">{`${b.account.currency} · ${formatMoney(b.base, baseCurrency, { parens: false })}`}</Text> : null}
          </View>
        )}
      </Pressable>
    );
  };

  /** A bank account: its name, then each currency it holds when there is more than one. */
  const bankAccountRow = (a: BankAccountView) => {
    const h = a.header;
    const single = a.rows.length === 1 ? a.rows[0] : null;
    const singleForeign = single && single.account.currency !== baseCurrency;
    const open = (cur?: string) => router.push({ pathname: '/account/[id]', params: { id: String(h.id), ...(cur ? { cur } : {}) } });
    return (
      <React.Fragment key={h.id}>
        <Pressable
          onPress={() => open()}
          onLongPress={() => router.push({ pathname: '/account/edit', params: { id: String(h.id) } })}
          accessibilityRole="button"
          accessibilityLabel={[
            h.name,
            groupInfo(h.grp).label,
            a.rows.length > 1 ? `${a.rows.length} currencies` : null,
            single ? formatMoney(single.native, single.account.currency, { parens: false }) : formatMoney(a.base, baseCurrency, { parens: false }),
          ]
            .filter(Boolean)
            .join(', ')}
          accessibilityHint="Opens the account. Hold to edit it."
          className="flex-row items-center border-b border-hairline bg-surface py-3 pl-4 pr-4 active:bg-surface-2"
        >
          <View className="mr-3">
            <AccountIcon account={h} size={26} />
          </View>
          <View className="flex-1">
            <Text className="text-[15px] text-ink">{h.name}</Text>
            <Text className="text-xs text-muted">
              {`${groupInfo(h.grp).label}${a.rows.length > 1 ? ` · ${a.rows.length} currencies` : ''}${h.include_in_totals ? '' : ' · Not in totals'}`}
            </Text>
          </View>
          {linkedChip(h.id, h.name)}
          <View className="items-end">
            {single ? (
              <Amount value={single.native} currency={single.account.currency} tone={single.native < 0 ? 'expense' : 'income'} className="text-[15px]" />
            ) : (
              <Amount value={a.base} currency={baseCurrency} tone={a.base < 0 ? 'expense' : 'income'} className="text-[15px]" />
            )}
            {singleForeign ? (
              <Text className="text-xs text-muted">{`${single!.account.currency} · ${formatMoney(single!.base, baseCurrency, { parens: false })}`}</Text>
            ) : null}
          </View>
        </Pressable>
        {a.rows.length > 1
          ? a.rows.map((r) => (
              <Pressable
                key={r.account.id}
                onPress={() => open(r.account.currency)}
                className="flex-row items-center border-b border-hairline bg-surface py-2 pl-14 pr-4 active:bg-surface-2"
                accessibilityLabel={`${h.name} ${r.account.currency}`}
              >
                <Text className="flex-1 text-sm font-medium text-muted">{r.account.currency}</Text>
                <View className="items-end">
                  <Text className="text-sm" style={{ color: r.native < 0 ? colors.expense : colors.income, fontVariant: ['tabular-nums'] }}>
                    {formatMoney(r.native, r.account.currency, { code: false, parens: false })}
                  </Text>
                  {r.account.currency !== baseCurrency ? (
                    <Text className="text-xs text-muted" style={{ fontVariant: ['tabular-nums'] }}>
                      {`≈ ${formatMoney(r.base, baseCurrency, { parens: false })}`}
                    </Text>
                  ) : null}
                </View>
              </Pressable>
            ))
          : null}
        {closed.has(h.id) ? null : (view.linked.get(h.id) ?? []).map((c) => row(c, true))}
      </React.Fragment>
    );
  };

  const cash = view.groups.filter((g) => g.group.key === 'cash');
  const others = view.groups.filter((g) => g.group.key !== 'cash');
  const groupSection = ({ group, items }: (typeof view.groups)[number]) => {
    const sum = items.reduce((s, b) => s + (b.mirrorOf == null ? b.base : 0), 0);
    return (
      <View key={group.key} className="mt-2">
        <SectionHead
          title={group.label}
          sum={group.mirrorsBank ? null : group.type === 'liability' ? -sum : sum}
          color={group.type === 'liability' ? colors.expense : colors.income}
          currency={baseCurrency}
          // Investments: their gains and losses day by day, across every platform.
          onPressTitle={group.key === 'investments' ? () => router.push('/investments') : undefined}
          titleHint={group.key === 'investments' ? 'Shows gains and losses day by day' : undefined}
          onAdd={() => addAccount({ grp: group.key })}
          addLabel={`Add ${group.label}`}
        />
        {items.map((b) => (
          <React.Fragment key={b.account.id}>
            {row(b, false)}
            {closed.has(b.account.id) ? null : (view.linked.get(b.account.id) ?? []).map((c) => row(c, true))}
          </React.Fragment>
        ))}
      </View>
    );
  };

  return (
    <View className="flex-1" style={{ backgroundColor: colors.canvas }}>
      <Stack.Screen
        options={{
          headerRight: () => <HeaderAction onPress={() => router.push('/account/edit')} label="Add account" icon="add" size={26} />,
        }}
      />
      <TotalsBar
        currency={baseCurrency}
        cells={[
          { label: 'Assets', value: view.assets, tone: 'income' },
          { label: 'Liabilities', value: view.liabilities, tone: 'expense' },
          { label: 'Net worth', value: view.assets - view.liabilities, tone: 'neutral', onPress: () => router.push('/net-worth'), hint: 'Shows how it changed month by month' },
        ]}
      />
      {hasInvestments ? <InvestmentsSwitch /> : null}
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        {cash.map(groupSection)}
        {view.banks.map(({ bank, accounts, base }) => (
          <View key={`bank-${bank.id}`} className="mt-2">
            <SectionHead
              title={bank.name}
              logo={bank.logo}
              sum={base}
              color={colors.income}
              currency={baseCurrency}
              onPressTitle={() => router.push({ pathname: '/bank/edit', params: { id: String(bank.id) } })}
              onAdd={() => setAddTo({ bank, first: accounts[0]?.header.id ?? null })}
              addLabel={`Add to ${bank.name}`}
            />
            {accounts.map(bankAccountRow)}
            {accounts.length === 0 ? (
              <Pressable onPress={() => addAccount({ bankId: String(bank.id) })} className="bg-surface px-4 py-3 active:bg-surface-2">
                <Text className="text-sm" style={{ color: colors.brandText }}>{`+ Add an account at ${bank.name}`}</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
        {others.map(groupSection)}

        <View className="mt-4 flex-row flex-wrap gap-2 px-4">
          <Chip action label="🏦 Bank" icon="add" iconColor={colors.brandText} accessibilityLabel="Add Bank" onPress={() => router.push('/bank/edit')} />
          {view.empty.map((g) => (
            <Chip key={g.key} action label={`${g.icon} ${g.label}`} icon="add" iconColor={colors.brandText} accessibilityLabel={`Add ${g.label}`} onPress={() => addAccount({ grp: g.key })} />
          ))}
        </View>
        <Text className="px-4 pt-4 text-center text-xs text-muted">Hold an account to edit it · tap a bank to edit it</Text>
      </ScrollView>

      <ChoiceSheet
        visible={!!addTo}
        title={addTo ? `Add to ${addTo.bank.name}` : ''}
        value={null}
        options={[
          { value: 'accounts', label: '🏦  Bank account', sub: 'Personal, joint or savings; one or more currencies' },
          { value: 'card', label: '💳  Credit card' },
          { value: 'debit_card', label: '💳  Debit card' },
          { value: 'loan', label: '🏛️  Loan' },
        ]}
        onClose={() => setAddTo(null)}
        onPick={(kind) => {
          const a = addTo!;
          setAddTo(null);
          if (kind === 'accounts') addAccount({ bankId: String(a.bank.id) });
          else addAccount({ grp: kind, ...(a.first != null ? { linkTo: String(a.first) } : {}) });
        }}
      />
    </View>
  );
}

/** Dropdown label for what is linked to a bank account: "Cards", "Loans", "Investments", or "Linked" when mixed. */
function linkedLabel(items: MoneyAccountBalance[]): string {
  const kind = (b: MoneyAccountBalance) =>
    b.account.grp === 'loan' ? 'Loans' : groupInfo(b.account.grp).mayLinkBank ? 'Investments' : 'Cards';
  const kinds = new Set(items.map(kind));
  return kinds.size === 1 ? [...kinds][0] : 'Linked';
}

function SectionHead({
  title,
  logo,
  sum,
  color,
  currency,
  onPressTitle,
  titleHint,
  onAdd,
  addLabel,
}: {
  title: string;
  logo?: string | null;
  sum: number | null;
  color: string;
  currency: string;
  onPressTitle?: () => void;
  titleHint?: string;
  onAdd: () => void;
  addLabel: string;
}) {
  return (
    <View className="flex-row items-center px-4 py-1.5">
      <Pressable
        onPress={onPressTitle}
        disabled={!onPressTitle}
        className="flex-1 flex-row items-center"
        hitSlop={6}
        accessibilityRole={onPressTitle ? 'button' : undefined}
        accessibilityHint={titleHint}
      >
        {logo !== undefined ? (
          <View className="mr-2">
            <BankLogo logo={logo} size={20} />
          </View>
        ) : null}
        <Text className="text-sm font-semibold text-muted">{title}</Text>
        {titleHint ? <Ionicons name="chevron-forward" size={14} color={colors.muted} style={{ marginLeft: 2 }} /> : null}
      </Pressable>
      {sum != null ? (
        // Below zero is red whatever the group, as on its rows (cash spent past what was entered).
        <Text className="text-sm" style={{ color: sum < 0 ? colors.expense : color, fontVariant: ['tabular-nums'] }}>
          {formatMoney(sum, currency, { code: false, parens: false })}
        </Text>
      ) : null}
      <Pressable onPress={onAdd} hitSlop={8} className="ml-3 h-7 w-7 items-center justify-center rounded-full bg-surface" accessibilityLabel={addLabel}>
        <Ionicons name="add" size={18} color={colors.brandText} />
      </Pressable>
    </View>
  );
}

