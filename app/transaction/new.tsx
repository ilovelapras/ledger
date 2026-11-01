import React, { useMemo } from 'react';
import { router, useLocalSearchParams } from 'expo-router';
import { today } from '../../domain/dates';
import type { FormMode } from '../../domain/txForm';
import { buildFormContext } from '../../db/formContext';
import { getSetting } from '../../db/settings';
import type { IncomeKind } from '../../domain/split';
import { formMode, getImportItem, importFormValues, markAdded, type ImportChoice } from '../../db/imports';
import { getTransaction } from '../../db/transactions';
import { useDb, useMutation } from '../../hooks/useLedger';
import { EntryForm } from '../../components/mm/EntryForm';
import { newEntryValues, transactionEntryValues } from '../../components/mm/entryValues';

/**
 * Params:
 *   mode       payment | receipt | transfer   (default: expense)
 *   date       YYYY-MM-DD                     (default: today; set when adding from a calendar day)
 *   accountId  prefill the account / transfer source
 *   toId       transfer destination (e.g. "Pay card")
 *   amount     prefill the amount (decimal text)
 *   copy       transaction id to copy (dated today)
 *   income     receipts: refund | payback (with fromId = the person paying back)
 *   note       prefill the note
 *   purpose    repeat (a new repeating transaction, monthly by default)
 *   importId   import inbox item to add (with `choice`, the inbox's JSON ImportChoice); saving marks it added
 */
export default function NewTransaction() {
  const p = useLocalSearchParams<{ mode?: string; date?: string; accountId?: string; toId?: string; amount?: string; copy?: string; income?: string; fromId?: string; note?: string; importId?: string; choice?: string; purpose?: string }>();
  const purpose = p.purpose === 'repeat' ? p.purpose : undefined;
  const db = useDb();
  const mutate = useMutation();

  const initial = useMemo(() => {
    const date = p.date && /^\d{4}-\d{2}-\d{2}$/.test(p.date) ? p.date : today();
    const item = p.importId ? getImportItem(db, Number(p.importId)) : null;
    if (item && p.choice) {
      const choice = JSON.parse(p.choice) as ImportChoice;
      const base = newEntryValues(formMode(choice.mode), item.date, null);
      return { ...base, ...importFormValues(db, item, choice), time: item.time ?? '', incomeKind: (choice.mode === 'refund' ? 'refund' : 'income') as IncomeKind };
    }
    if (p.copy) {
      const tx = getTransaction(db, Number(p.copy));
      const v = tx ? transactionEntryValues(tx, buildFormContext(db)) : null;
      if (v) return { ...v, date, time: '', reference: '' };
    }
    const mode: FormMode = p.mode === 'receipt' || p.mode === 'transfer' ? p.mode : 'payment';
    const last = getSetting(db, 'last_money_account');
    const acct = p.accountId ? Number(p.accountId) : last ? Number(last) : null;
    const v = newEntryValues(mode, date, acct);
    if (mode === 'transfer' && p.toId) v.toId = Number(p.toId);
    if (mode === 'receipt' && (p.income === 'refund' || p.income === 'payback')) v.incomeKind = p.income;
    if (mode === 'receipt' && p.income === 'payback' && p.fromId) v.fromId = Number(p.fromId);
    if (p.amount) {
      if (mode === 'transfer') v.sent = p.amount;
      else v.lines[0].amount = p.amount;
    }
    if (p.note) v.description = p.note;
    if (purpose === 'repeat') v.repeat = 'monthly';
    return v;
    // Computed once per screen.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <EntryForm
      initial={initial}
      purpose={purpose}
      title={purpose === 'repeat' ? 'New repeat transaction' : undefined}
      onSaved={(id, again) => {
        if (p.importId) mutate((d) => markAdded(d, Number(p.importId), id));
        if (!again) router.back();
      }}
    />
  );
}
