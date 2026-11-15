import React, { useState } from 'react';
import { Alert } from 'react-native';
import { router } from 'expo-router';
import { today } from '../../domain/dates';
import { investmentBrand } from '../../domain/banks';
import { formatMoney, parseMoney, toDecimalString } from '../../domain/money';
import type { Account } from '../../domain/types';
import { previewValuation, recordValuation, type ValuationPreview } from '../../db/investments';
import { useDb, useMutation } from '../../hooks/useLedger';
import { FloatingButton, showToast } from '../ui';
import { colors } from '../ui/theme';
import { PromptModal } from '../sheets/PromptModal';

/**
 * Money Manager's "modify balance": type what the bank or platform shows today.
 * Investments: the difference is that day's market gain or loss, booked straight away (kept out of income and
 * spending; see db/investments.ts). The first time, the user says whether the gap is from the market or from a
 * starting balance that was off. Other accounts: the entry form opens with the difference filled in, to say what it was.
 */
export function UpdateBalanceButton({ account, balance, bottom }: { account: Account; balance: number; bottom: number }) {
  const db = useDb();
  const mutate = useMutation();
  const [open, setOpen] = useState(false);
  const investment = account.grp === 'investments';
  const ccy = account.currency;
  const where = investmentBrand(account.brand)?.name ?? (investment ? 'the platform' : 'the bank');
  const money = (v: number) => formatMoney(v, ccy, { parens: false });

  const record = (value: number, firstAs?: 'gain' | 'opening') => {
    const r = mutate((d) => recordValuation(d, { accountId: account.id, date: today(), value, source: 'manual', firstAs }), 'Could not update');
    if (!r) return;
    showToast(r.change === 0 ? 'Value updated' : `${r.change > 0 ? 'Investment gain' : 'Investment loss'} ${money(Math.abs(r.change))} recorded`);
  };

  const submit = (text: string) => {
    const value = parseMoney(text, ccy);
    if (value == null) {
      Alert.alert('Enter an amount', 'Type the balance as a number, e.g. 1,250.00.');
      return;
    }
    setOpen(false);
    if (!investment) {
      const diff = value - balance;
      if (diff === 0) return showToast('The balance already matches');
      router.push({
        pathname: '/transaction/new',
        params: { mode: diff < 0 ? 'payment' : 'receipt', accountId: String(account.id), amount: toDecimalString(Math.abs(diff), ccy), note: 'Balance update' },
      });
      return;
    }
    let p: ValuationPreview;
    try {
      p = previewValuation(db, { accountId: account.id, date: today(), value });
    } catch (e) {
      Alert.alert('Could not update', e instanceof Error ? e.message : String(e));
      return;
    }
    if (p.change === 0) return record(value);
    if (!p.first) return record(value);
    Alert.alert(
      'First update',
      `Your records show ${money(p.book)}; ${where} shows ${money(value)} (${p.change > 0 ? '+' : '−'}${money(Math.abs(p.change))}). Where does the difference come from?`,
      [
        { text: 'Cancel', style: 'cancel' },
        { text: 'Starting balance was off', onPress: () => record(value, 'opening') },
        { text: 'Market gain or loss', onPress: () => record(value, 'gain') },
      ]
    );
  };

  return (
    <>
      <FloatingButton
        onPress={() => setOpen(true)}
        label={investment ? `Update the value of ${account.name}` : `Update the balance of ${account.name}`}
        text={investment ? 'Update value' : 'Update balance'}
        color={colors.income}
        side="left"
        bottom={bottom}
      />
      <PromptModal
        visible={open}
        title={investment ? 'Update value' : 'Update balance'}
        message={
          investment
            ? `What is ${account.name} worth today? Type the total ${where} shows (cash and holdings).`
            : `What does ${where} show for ${account.name} today?`
        }
        initial={toDecimalString(balance, ccy)}
        keyboardType="decimal-pad"
        confirmLabel="Update"
        onCancel={() => setOpen(false)}
        onSubmit={submit}
      />
    </>
  );
}
