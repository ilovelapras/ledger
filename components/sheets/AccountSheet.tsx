import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { today } from '../../domain/dates';
import { formatMoney } from '../../domain/money';
import { accountPickSections, type MoneyAccount } from '../../db/moneyAccounts';
import { groupInfo } from '../../domain/accountGroups';
import { useLedgerQuery, useSettings } from '../../hooks/useLedger';
import { AccountIcon, BankLogo } from '../accounts/AccountIcon';
import { SectionLabel } from '../ui';
import { colors } from '../ui/theme';
import { BottomSheet } from './BottomSheet';

/**
 * Pick the account an entry uses. Grouped as on the Accounts tab (cash, each bank with its accounts and cards,
 * then the rest), one row per account and currency with its balance, so two currencies of one account or two
 * cards of one bank are easy to tell apart.
 */
export function AccountSheet({
  visible,
  title = 'Account',
  onClose,
  onPick,
  exclude,
}: {
  visible: boolean;
  title?: string;
  onClose: () => void;
  onPick: (a: MoneyAccount) => void;
  exclude?: number | null;
}) {
  const t = today();
  const sections = useLedgerQuery((db) => (visible ? accountPickSections(db, t) : []), [t, visible]);
  const { baseCurrency } = useSettings();
  const shown = sections.map((s) => ({ ...s, rows: s.rows.filter((b) => b.account.id !== exclude) })).filter((s) => s.rows.length);
  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      <ScrollView>
        {shown.map((s) => (
          <View key={s.key}>
            <View className="flex-row items-center px-4 pb-1 pt-3">
              {s.logo !== undefined ? (
                <View className="mr-2">
                  <BankLogo logo={s.logo} size={18} />
                </View>
              ) : null}
              <SectionLabel className="">{s.title}</SectionLabel>
            </View>
            {s.rows.map((b) => {
              const a = b.account;
              const debit = groupInfo(a.grp).mirrorsBank;
              const amount = a.type === 'liability' ? -b.native : b.native;
              const several = s.rows.filter((x) => x.account.name === a.name).length > 1;
              const name = a.currency !== baseCurrency || several ? `${a.name} · ${a.currency}` : a.name;
              // Under a bank the heading already says which bank; say what kind of account it is instead.
              const kind = s.logo !== undefined || debit ? groupInfo(a.grp).label : null;
              const balance = debit ? null : formatMoney(amount, a.currency, { code: a.currency !== baseCurrency, parens: false });
              return (
                <Pressable
                  key={a.id}
                  onPress={() => onPick(a)}
                  accessibilityRole="button"
                  accessibilityLabel={[name, kind, balance ? `balance ${balance}` : null].filter(Boolean).join(', ')}
                  className="min-h-[52px] flex-row items-center border-b border-hairline px-4 py-2 active:bg-surface-2"
                >
                  <AccountIcon account={a} size={26} />
                  <View className="ml-3 flex-1">
                    <Text numberOfLines={1} className="text-[15px] text-ink">
                      {name}
                    </Text>
                    {kind ? <Text className="text-xs text-muted">{kind}</Text> : null}
                  </View>
                  {balance ? (
                    <Text className="ml-2 text-sm" style={{ color: amount < 0 ? colors.expense : colors.muted, fontVariant: ['tabular-nums'] }}>
                      {balance}
                    </Text>
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        ))}
        {shown.length === 0 ? <Text className="p-6 text-center text-sm text-muted">Add an account in the Accounts tab first.</Text> : null}
      </ScrollView>
    </BottomSheet>
  );
}
