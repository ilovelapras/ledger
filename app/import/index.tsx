import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format, parseISO } from 'date-fns';
import { parseAlert } from '../../domain/importing/alerts';
import type { ImportSource } from '../../domain/importing/types';
import { today } from '../../domain/dates';
import { formatMoney } from '../../domain/money';
import { listAccounts } from '../../db/accounts';
import {
  addCandidates,
  cannotAddReason,
  confirmItems,
  dismissItems,
  listPending,
  markMatched,
  type ImportChoice,
  type ImportMode,
  type InboxItem,
} from '../../db/imports';
import { postingAccount } from '../../db/moneyAccounts';
import { useDb, useLedgerQuery, useMutation } from '../../hooks/useLedger';
import { BankLogo } from '../../components/mm/AccountIcon';
import { ScopeTag } from '../../components/mm/Common';
import { AccountSheet, CategorySheet, ChoiceSheet } from '../../components/mm/Sheets';
import { MM } from '../../components/mm/theme';

const SOURCES: ImportSource[] = ['pdf', 'notification', 'email', 'shortcut'];

const MODE_LABEL: Record<ImportMode, string> = { payment: 'Expense', receipt: 'Income', refund: 'Refund', transfer: 'Transfer' };

type Sheet = { id: number; kind: 'mode' | 'category' | 'account' | 'other' } | null;

/**
 * Import inbox: transactions found in bank alerts, emails and statements. Nothing is booked until added here.
 * Params (deep link ledger://import?text=…&sender=…&source=shortcut, e.g. from an iPhone Shortcut): `text` is an
 * alert to read into the inbox; text that isn't a transaction opens a new entry with it as the note.
 */
export default function ImportInbox() {
  const p = useLocalSearchParams<{ text?: string; sender?: string; source?: string }>();
  const db = useDb();
  const mutate = useMutation();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!p.text) return;
    const source = SOURCES.includes(p.source as ImportSource) ? (p.source as ImportSource) : 'shortcut';
    const c = parseAlert(p.text, { source, sender: p.sender ?? null, today: today() });
    if (c) mutate((d) => addCandidates(d, [c]));
    else router.replace({ pathname: '/transaction/new', params: { note: p.text.slice(0, 200) } });
  }, [p.text]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = useLedgerQuery(listPending, []);
  const accounts = useLedgerQuery((d) => new Map(listAccounts(d, true).map((a) => [a.id, a])), []);
  // The user's changes to the suggestions, and which items are ticked (all addable ones, until changed).
  const [edits, setEdits] = useState<Record<number, Partial<ImportChoice>>>({});
  const [unticked, setUnticked] = useState<Set<number>>(new Set());
  const [keepMatch, setKeepMatch] = useState<Set<number>>(new Set());
  const [sheet, setSheet] = useState<Sheet>(null);

  const choice = (it: InboxItem): ImportChoice => ({ ...it.suggestion, ...edits[it.id] });
  const edit = (id: number, patch: Partial<ImportChoice>) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }));

  const toReview = items.filter((it) => it.matchId == null || keepMatch.has(it.id));
  const matched = items.filter((it) => it.matchId != null && !keepMatch.has(it.id));
  const reasons = useMemo(() => new Map(toReview.map((it) => [it.id, cannotAddReason(db, it, choice(it))])), [toReview, edits]); // eslint-disable-line react-hooks/exhaustive-deps
  const ticked = toReview.filter((it) => !unticked.has(it.id) && !reasons.get(it.id));

  const toggle = (id: number) =>
    setUnticked((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const name = (id: number | null) => {
    const a = id != null ? accounts.get(id) : undefined;
    if (!a) return null;
    const parent = a.parent_id != null && (a.type === 'income' || a.type === 'expense') ? accounts.get(a.parent_id) : undefined;
    return `${a.icon ? `${a.icon} ` : ''}${parent ? `${parent.name} › ` : ''}${a.name}`;
  };

  const openInForm = (it: InboxItem) =>
    router.push({ pathname: '/transaction/new', params: { importId: String(it.id), choice: JSON.stringify(choice(it)) } });

  const addTicked = () => {
    if (!ticked.length) return;
    mutate((d) => confirmItems(d, ticked.map((it) => ({ id: it.id, choice: choice(it) }))), 'Could not add');
  };

  const current = sheet ? items.find((it) => it.id === sheet.id) : undefined;

  return (
    <View className="flex-1" style={{ backgroundColor: MM.bg }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <Pressable onPress={() => router.push('/import/setup')} hitSlop={10} className="px-2" accessibilityLabel="Import settings">
              <Ionicons name="add-circle-outline" size={24} color="#111827" />
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: 120 }}>
        {items.length === 0 ? (
          <View className="items-center px-8 pt-16">
            <Ionicons name="file-tray-outline" size={40} color={MM.muted} />
            <Text className="mt-3 text-center text-base text-gray-700">Nothing to review</Text>
            <Text className="mt-1 text-center text-sm text-gray-500">
              Transactions from bank alerts, emails and statements appear here. You choose what gets added.
            </Text>
            <Pressable onPress={() => router.push('/import/setup')} className="mt-4 rounded-full px-4 py-2" style={{ backgroundColor: MM.accent }}>
              <Text className="font-medium text-white">Set up importing</Text>
            </Pressable>
          </View>
        ) : null}

        {toReview.length ? (
          <View className="mt-2">
            <View className="flex-row items-center justify-between px-4 py-2">
              <Text className="text-xs font-semibold uppercase text-gray-500">{`To review · ${toReview.length}`}</Text>
              <Pressable
                onPress={() => setUnticked(ticked.length ? new Set(toReview.map((it) => it.id)) : new Set())}
                hitSlop={6}
              >
                <Text className="text-xs font-medium" style={{ color: MM.accent }}>
                  {ticked.length ? 'Select none' : 'Select all'}
                </Text>
              </Pressable>
            </View>
            {toReview.map((it) => {
              const c = choice(it);
              const reason = reasons.get(it.id) ?? null;
              const on = !reason && !unticked.has(it.id);
              const color = c.mode === 'transfer' ? MM.transfer : it.direction === 'out' ? MM.expense : MM.income;
              return (
                <View key={it.id} className="flex-row items-start border-b border-gray-100 bg-white px-3 py-2.5">
                  <Pressable
                    onPress={() => (reason ? openInForm(it) : toggle(it.id))}
                    hitSlop={6}
                    className="mr-2 mt-1"
                    accessibilityRole="checkbox"
                    accessibilityState={{ checked: on, disabled: !!reason }}
                  >
                    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? MM.accent : '#d1d5db'} />
                  </Pressable>
                  <View className="mr-2 mt-0.5">
                    <BankLogo logo={it.bank} size={24} />
                  </View>
                  <View className="flex-1">
                    <Pressable onPress={() => openInForm(it)}>
                      <Text numberOfLines={1} className="text-[15px] text-gray-900">
                        {c.note || it.description || '(no description)'}
                      </Text>
                      <Text className="text-xs text-gray-500">
                        {`${format(parseISO(it.date), 'EEE d MMM')}${it.time ? ` ${it.time}` : ''}${it.account_hint ? ` · ••${it.account_hint}` : ''}`}
                      </Text>
                    </Pressable>
                    <View className="mt-1 flex-row flex-wrap items-center gap-1.5">
                      <Chip label={MODE_LABEL[c.mode]} onPress={() => setSheet({ id: it.id, kind: 'mode' })} />
                      {c.mode === 'transfer' ? (
                        <Chip
                          label={name(c.otherAccountId) ?? (it.direction === 'out' ? 'To account?' : 'From account?')}
                          missing={c.otherAccountId == null}
                          onPress={() => setSheet({ id: it.id, kind: 'other' })}
                        />
                      ) : (
                        <Chip label={name(c.categoryId) ?? 'Category?'} missing={c.categoryId == null} onPress={() => setSheet({ id: it.id, kind: 'category' })} />
                      )}
                      <Chip label={name(c.accountId) ?? 'Account?'} missing={c.accountId == null} onPress={() => setSheet({ id: it.id, kind: 'account' })} />
                      {c.mode === 'payment' ? (
                        <Pressable onPress={() => edit(it.id, { scope: c.scope === 'household' ? 'personal' : 'household' })} hitSlop={4}>
                          <ScopeTag scope={c.scope} />
                        </Pressable>
                      ) : null}
                    </View>
                    {reason ? (
                      <Pressable onPress={() => openInForm(it)}>
                        <Text className="mt-1 text-xs" style={{ color: MM.accent }}>{`${reason} — tap to open`}</Text>
                      </Pressable>
                    ) : null}
                  </View>
                  <View className="items-end">
                    <Text className="text-[15px]" style={{ color, fontVariant: ['tabular-nums'] }}>
                      {formatMoney(it.amount, it.currency, { code: it.currency !== (accounts.get(c.accountId ?? -1)?.currency ?? it.currency) })}
                    </Text>
                    <Pressable onPress={() => mutate((d) => dismissItems(d, [it.id]))} hitSlop={8} className="mt-2" accessibilityLabel="Dismiss">
                      <Ionicons name="close-circle-outline" size={20} color={MM.muted} />
                    </Pressable>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        {matched.length ? (
          <View className="mt-4">
            <Text className="px-4 py-2 text-xs font-semibold uppercase text-gray-500">{`Already in your books? · ${matched.length}`}</Text>
            {matched.map((it) => (
              <View key={it.id} className="flex-row items-center border-b border-gray-100 bg-white px-4 py-2.5">
                <BankLogo logo={it.bank} size={22} />
                <View className="mx-2 flex-1">
                  <Text numberOfLines={1} className="text-sm text-gray-900">
                    {it.suggestion.note || it.description}
                  </Text>
                  <Text className="text-xs text-gray-500">{`${format(parseISO(it.date), 'd MMM')} · ${formatMoney(it.amount, it.currency)}`}</Text>
                </View>
                <Pressable onPress={() => router.push(`/transaction/${it.matchId}`)} hitSlop={6} className="mr-3">
                  <Text className="text-xs text-gray-500 underline">View</Text>
                </Pressable>
                <Pressable onPress={() => setKeepMatch((s) => new Set(s).add(it.id))} hitSlop={6} className="mr-3">
                  <Text className="text-xs font-medium" style={{ color: MM.muted }}>
                    Add anyway
                  </Text>
                </Pressable>
                <Pressable onPress={() => mutate((d) => markMatched(d, it.id, it.matchId!))} hitSlop={6}>
                  <Text className="text-xs font-semibold" style={{ color: MM.accent }}>
                    Same
                  </Text>
                </Pressable>
              </View>
            ))}
            <Text className="px-4 pt-2 text-xs text-gray-500">"Same" links it to the transaction you already entered, so it isn't counted twice.</Text>
          </View>
        ) : null}
      </ScrollView>

      {toReview.length ? (
        <View className="absolute bottom-0 left-0 right-0 flex-row border-t border-gray-200 bg-white px-4 pt-3" style={{ paddingBottom: insets.bottom + 12 }}>
          <Pressable
            onPress={() => mutate((d) => dismissItems(d, ticked.map((it) => it.id)))}
            disabled={!ticked.length}
            className="mr-3 flex-1 items-center rounded-lg border border-gray-300 py-3"
          >
            <Text className="font-medium" style={{ color: ticked.length ? '#374151' : '#9ca3af' }}>
              Dismiss
            </Text>
          </Pressable>
          <Pressable onPress={addTicked} disabled={!ticked.length} className="flex-[2] items-center rounded-lg py-3" style={{ backgroundColor: ticked.length ? MM.accent : '#f3a5a7' }}>
            <Text className="font-semibold text-white">{ticked.length ? `Add ${ticked.length}` : 'Add'}</Text>
          </Pressable>
        </View>
      ) : null}

      <ChoiceSheet<ImportMode>
        visible={sheet?.kind === 'mode'}
        title="Type"
        value={current ? choice(current).mode : null}
        options={(current?.direction === 'in' ? (['receipt', 'refund', 'transfer'] as ImportMode[]) : (['payment', 'transfer'] as ImportMode[])).map((m) => ({
          value: m,
          label: MODE_LABEL[m],
          sub:
            m === 'refund'
              ? 'Money back that lowers an expense (shop refund, a friend’s share)'
              : m === 'transfer'
                ? current?.direction === 'in'
                  ? 'From another of your accounts, or a friend paying you back'
                  : 'To another of your accounts, or lending to a friend'
                : undefined,
        }))}
        onClose={() => setSheet(null)}
        onPick={(mode) => {
          if (current) edit(current.id, { mode, categoryId: null });
          setSheet(null);
        }}
      />
      <CategorySheet
        visible={sheet?.kind === 'category'}
        type={current && choice(current).mode === 'receipt' ? 'income' : 'expense'}
        onClose={() => setSheet(null)}
        onPick={(id) => {
          if (current) edit(current.id, { categoryId: id });
          setSheet(null);
        }}
      />
      <AccountSheet
        visible={sheet?.kind === 'account' || sheet?.kind === 'other'}
        title={sheet?.kind === 'other' ? (current?.direction === 'out' ? 'To' : 'From') : 'Account'}
        exclude={current ? (sheet?.kind === 'other' ? choice(current).accountId : choice(current).otherAccountId) : null}
        onClose={() => setSheet(null)}
        onPick={(picked) => {
          // A debit card spends from its bank account (as in the entry form).
          const bank = picked.grp === 'debit_card' && picked.payment_account_id != null ? postingAccount(db, picked.payment_account_id, picked.currency) : null;
          const id = (bank ?? picked).id;
          if (current) edit(current.id, sheet?.kind === 'other' ? { otherAccountId: id } : { accountId: id });
          setSheet(null);
        }}
      />
    </View>
  );
}

function Chip({ label, onPress, missing }: { label: string; onPress: () => void; missing?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      hitSlop={4}
      className="max-w-[180px] rounded border px-1.5 py-0.5"
      style={{ borderColor: missing ? MM.accent : MM.border, backgroundColor: missing ? '#fef2f2' : '#f9fafb' }}
    >
      <Text numberOfLines={1} className="text-[11px]" style={{ color: missing ? MM.accent : '#374151' }}>
        {label}
      </Text>
    </Pressable>
  );
}
