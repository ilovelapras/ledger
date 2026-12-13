import React, { useEffect, useMemo, useState } from 'react';
import { Pressable, SectionList, Text, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { format, parseISO } from 'date-fns';
import { parseAlert } from '../../domain/importing/alerts';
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
  reopenItems,
  type HandledItem,
  type ImportChoice,
  type ImportMode,
  type InboxItem,
} from '../../db/imports';
import { pickedAccountId } from '../../db/moneyAccounts';
import { useDb, useLedgerQuery, useMutation } from '../../hooks/useLedger';
import { Chip, EmptyState, HeaderAction, outText, ScopeTag, SectionLabel, showToast, Tag } from '../../components/ui';
import { colors } from '../../components/ui/theme';
import { BankLogo } from '../../components/accounts/AccountIcon';
import { AccountSheet } from '../../components/sheets/AccountSheet';
import { CategorySheet } from '../../components/sheets/CategorySheet';
import { ChoiceSheet } from '../../components/sheets/ChoiceSheet';

const MODE_LABEL: Record<ImportMode, string> = { payment: 'Expense', receipt: 'Income', refund: 'Refund', transfer: 'Transfer' };

type Sheet = { id: number; kind: 'mode' | 'category' | 'account' | 'other' } | null;

/**
 * Text handed in from outside (the ledger://import link, which any app or web page can open, an iPhone Shortcut,
 * text pasted in Import settings) is stored as source 'shortcut'. It starts unticked and is tagged, so a made-up
 * "bank alert" is never added by a quick "Add all".
 */
const fromOutside = (it: InboxItem) => it.source === 'shortcut';

/**
 * Import inbox: transactions found in bank alerts, emails and statements. Nothing is booked until added here.
 * Params (deep link ledger://import?text=…&sender=…, e.g. from an iPhone Shortcut): `text` is an alert to read into
 * the inbox; text that isn't a transaction opens a new entry with it as the note. A link's item is always stored as
 * 'shortcut' (an old `source=` param is ignored), so a link can't pass itself off as a notification or an email.
 */
export default function ImportInbox() {
  const p = useLocalSearchParams<{ text?: string; sender?: string }>();
  const db = useDb();
  const mutate = useMutation();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (!p.text) return;
    const c = parseAlert(p.text, { source: 'shortcut', sender: p.sender ?? null, today: today() });
    if (c) mutate((d) => addCandidates(d, [c]));
    else router.replace({ pathname: '/transaction/new', params: { note: p.text.slice(0, 200) } });
  }, [p.text]); // eslint-disable-line react-hooks/exhaustive-deps

  const items = useLedgerQuery(listPending, []);
  const accounts = useLedgerQuery((d) => new Map(listAccounts(d, true).map((a) => [a.id, a])), []);
  // The user's changes to the suggestions, and their ticks (until changed: every addable item, except those from outside).
  const [edits, setEdits] = useState<Record<number, Partial<ImportChoice>>>({});
  const [picked, setPicked] = useState<Map<number, boolean>>(new Map());
  const [keepMatch, setKeepMatch] = useState<Set<number>>(new Set());
  const [sheet, setSheet] = useState<Sheet>(null);

  const choice = (it: InboxItem): ImportChoice => ({ ...it.suggestion, ...edits[it.id] });
  const edit = (id: number, patch: Partial<ImportChoice>) => setEdits((e) => ({ ...e, [id]: { ...e[id], ...patch } }));
  const isOn = (it: InboxItem) => picked.get(it.id) ?? !fromOutside(it);

  const toReview = useMemo(() => items.filter((it) => it.matchId == null || keepMatch.has(it.id)), [items, keepMatch]);
  const matched = useMemo(() => items.filter((it) => it.matchId != null && !keepMatch.has(it.id)), [items, keepMatch]);
  const reasons = useMemo(() => new Map(toReview.map((it) => [it.id, cannotAddReason(db, it, choice(it))])), [toReview, edits]); // eslint-disable-line react-hooks/exhaustive-deps
  const ticked = toReview.filter((it) => isOn(it) && !reasons.get(it.id));

  const toggle = (it: InboxItem) => setPicked((cur) => new Map(cur).set(it.id, !isOn(it)));

  const name = (id: number | null) => {
    const a = id != null ? accounts.get(id) : undefined;
    if (!a) return null;
    const parent = a.parent_id != null && (a.type === 'income' || a.type === 'expense') ? accounts.get(a.parent_id) : undefined;
    return `${a.icon ? `${a.icon} ` : ''}${parent ? `${parent.name} › ` : ''}${a.name}`;
  };

  const openInForm = (it: InboxItem) =>
    router.push({ pathname: '/transaction/new', params: { importId: String(it.id), choice: JSON.stringify(choice(it)) } });

  // Dismiss, Add and "Same" each say what happened, with Undo: the items come back with their bank text.
  const handled = (list: InboxItem[]): HandledItem[] => list.map((it) => ({ id: it.id, raw: it.raw }));
  const undo = (items: HandledItem[], removeTransactions = false) => ({
    label: 'Undo',
    onPress: () => mutate((d) => reopenItems(d, items, { removeTransactions }), 'Could not undo'),
  });
  const plural = (n: number) => (n === 1 ? '1 item' : `${n} items`);
  const dismiss = (list: InboxItem[]) => {
    const items = handled(list);
    if (mutate((d) => (dismissItems(d, items.map((h) => h.id)), true))) showToast(`Dismissed ${plural(items.length)}`, undo(items));
  };
  const addTicked = () => {
    if (!ticked.length) return;
    const items = handled(ticked);
    const ids = mutate((d) => confirmItems(d, ticked.map((it) => ({ id: it.id, choice: choice(it) }))), 'Could not add');
    if (ids) showToast(`Added ${ids.length === 1 ? '1 transaction' : `${ids.length} transactions`}`, undo(items, true));
  };
  const same = (it: InboxItem) => {
    const items = handled([it]);
    if (mutate((d) => (markMatched(d, it.id, it.matchId!), true))) showToast('Marked as already in your books', undo(items));
  };

  const current = sheet ? items.find((it) => it.id === sheet.id) : undefined;

  /** A transaction found in a bank message: tick, logo, note and date, the choices as chips, amount, ×. */
  const reviewRow = (it: InboxItem) => {
    const c = choice(it);
    const reason = reasons.get(it.id) ?? null;
    const on = !reason && isOn(it);
    const color = c.mode === 'transfer' ? colors.transfer : it.direction === 'out' ? colors.expense : colors.income;
    return (
      <View className="flex-row items-start border-b border-hairline bg-surface px-3 py-2.5">
        <Pressable
          onPress={() => (reason ? openInForm(it) : toggle(it))}
          hitSlop={6}
          className="mr-2 mt-1"
          accessibilityRole="checkbox"
          accessibilityState={{ checked: on, disabled: !!reason }}
        >
          <Ionicons name={on ? 'checkbox' : 'square-outline'} size={20} color={on ? colors.brandText : colors.lineStrong} />
        </Pressable>
        <View className="mr-2 mt-0.5">
          <BankLogo logo={it.bank} size={24} />
        </View>
        <View className="flex-1">
          <Pressable onPress={() => openInForm(it)}>
            <Text numberOfLines={1} className="text-[15px] text-ink">
              {c.note || it.description || '(no description)'}
            </Text>
            <Text className="text-xs text-muted">
              {`${format(parseISO(it.date), 'EEE d MMM')}${it.time ? ` ${it.time}` : ''}${it.account_hint ? ` · ••${it.account_hint}` : ''}`}
            </Text>
          </Pressable>
          {/* Each chip says which choice it is ("Account: DBS Savings", "Category: choose"), not only its value. */}
          <View className="mt-1 flex-row flex-wrap items-center gap-1.5">
            <Chip
              menu
              label={MODE_LABEL[c.mode]}
              accessibilityLabel={`Type: ${MODE_LABEL[c.mode]}`}
              className="max-w-[180px]"
              onPress={() => setSheet({ id: it.id, kind: 'mode' })}
            />
            {c.mode === 'transfer' ? (
              <Chip
                menu
                label={name(c.otherAccountId) ?? (it.direction === 'out' ? 'To account?' : 'From account?')}
                accessibilityLabel={`${it.direction === 'out' ? 'To account' : 'From account'}: ${name(c.otherAccountId) ?? 'choose'}`}
                missing={c.otherAccountId == null}
                className="max-w-[180px]"
                onPress={() => setSheet({ id: it.id, kind: 'other' })}
              />
            ) : (
              <Chip
                menu
                label={name(c.categoryId) ?? 'Category?'}
                accessibilityLabel={`Category: ${name(c.categoryId) ?? 'choose'}`}
                missing={c.categoryId == null}
                className="max-w-[180px]"
                onPress={() => setSheet({ id: it.id, kind: 'category' })}
              />
            )}
            <Chip
              menu
              label={name(c.accountId) ?? 'Account?'}
              accessibilityLabel={`Account: ${name(c.accountId) ?? 'choose'}`}
              missing={c.accountId == null}
              className="max-w-[180px]"
              onPress={() => setSheet({ id: it.id, kind: 'account' })}
            />
            {fromOutside(it) ? <Tag label="Link or paste" /> : null}
            {c.mode === 'payment' ? (
              <Pressable onPress={() => edit(it.id, { scope: c.scope === 'household' ? 'personal' : 'household' })} hitSlop={4}>
                <ScopeTag scope={c.scope} />
              </Pressable>
            ) : null}
          </View>
          {reason ? (
            <Pressable onPress={() => openInForm(it)}>
              <Text className="mt-1 text-xs" style={{ color: colors.brandText }}>{`${reason} — tap to open`}</Text>
            </Pressable>
          ) : null}
        </View>
        <View className="items-end">
          <Text className="text-[15px]" style={{ color, fontVariant: ['tabular-nums'] }}>
            {(it.direction === 'out' && c.mode !== 'transfer' ? outText : formatMoney)(it.amount, it.currency, { code: it.currency !== (accounts.get(c.accountId ?? -1)?.currency ?? it.currency) })}
          </Text>
          <Pressable onPress={() => dismiss([it])} hitSlop={8} className="mt-2 h-11 w-11 items-center justify-center" accessibilityRole="button" accessibilityLabel="Dismiss">
            <Ionicons name="close-circle-outline" size={20} color={colors.muted} />
          </Pressable>
        </View>
      </View>
    );
  };

  /** An item that looks like one already entered: View it, add it anyway, or link it ("Same"). */
  const matchedRow = (it: InboxItem) => (
    <View className="flex-row items-center border-b border-hairline bg-surface px-4 py-2.5">
      <BankLogo logo={it.bank} size={22} />
      <View className="mx-2 flex-1">
        <Text numberOfLines={1} className="text-sm text-ink">
          {it.suggestion.note || it.description}
        </Text>
        <Text className="text-xs text-muted">{`${format(parseISO(it.date), 'd MMM')} · ${formatMoney(it.amount, it.currency)}`}</Text>
      </View>
      <Pressable onPress={() => router.push(`/transaction/${it.matchId}`)} hitSlop={6} className="mr-3">
        <Text className="text-xs text-muted underline">View</Text>
      </Pressable>
      <Pressable onPress={() => setKeepMatch((s) => new Set(s).add(it.id))} hitSlop={6} className="mr-3">
        <Text className="text-xs font-medium" style={{ color: colors.muted }}>
          Add anyway
        </Text>
      </Pressable>
      <Pressable onPress={() => same(it)} hitSlop={6}>
        <Text className="text-xs font-semibold" style={{ color: colors.brandText }}>
          Same
        </Text>
      </Pressable>
    </View>
  );

  return (
    <View className="flex-1" style={{ backgroundColor: colors.canvas }}>
      <Stack.Screen
        options={{
          headerRight: () => (
            <HeaderAction onPress={() => router.push('/import/setup')} label="Import settings" icon="add-circle-outline" />
          ),
        }}
      />
      <SectionList
        sections={[
          ...(toReview.length ? [{ key: 'review', data: toReview }] : []),
          ...(matched.length ? [{ key: 'matched', data: matched }] : []),
        ]}
        keyExtractor={(it) => String(it.id)}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={{ paddingBottom: 120 }}
        ListEmptyComponent={
          <EmptyState
            icon="file-tray-outline"
            title="Nothing to review"
            text="Transactions from bank alerts, emails and statements appear here. You choose what gets added."
            action="Set up importing"
            onAction={() => router.push('/import/setup')}
          />
        }
        renderSectionHeader={({ section }) =>
          section.key === 'review' ? (
            <View className="mt-2 px-4 py-2">
              <View className="flex-row items-center justify-between">
                <SectionLabel className="">{`To review · ${toReview.length}`}</SectionLabel>
                <Pressable
                  onPress={() => setPicked(new Map(toReview.map((it) => [it.id, !ticked.length])))}
                  hitSlop={6}
                  accessibilityRole="button"
                >
                  <Text className="text-xs font-medium" style={{ color: colors.brandText }}>
                    {ticked.length ? 'Select none' : 'Select all'}
                  </Text>
                </Pressable>
              </View>
              {toReview.some(fromOutside) ? (
                <Text className="mt-1 text-xs text-muted">Items from a link, a Shortcut or pasted text start unticked: tick the ones you recognise.</Text>
              ) : null}
            </View>
          ) : (
            <SectionLabel className="mt-4 px-4 py-2">{`Already in your books? · ${matched.length}`}</SectionLabel>
          )
        }
        renderSectionFooter={({ section }) =>
          section.key === 'matched' ? (
            <Text className="px-4 pt-2 text-xs text-muted">"Same" links it to the transaction you already entered, so it isn't counted twice.</Text>
          ) : null
        }
        renderItem={({ item, section }) => (section.key === 'review' ? reviewRow(item) : matchedRow(item))}
      />

      {toReview.length ? (
        <View className="absolute bottom-0 left-0 right-0 flex-row border-t border-line bg-surface px-4 pt-3" style={{ paddingBottom: insets.bottom + 12 }}>
          <Pressable
            onPress={() => dismiss(ticked)}
            disabled={!ticked.length}
            className="mr-3 flex-1 items-center rounded-lg border border-line-strong py-3"
          >
            <Text className="font-medium" style={{ color: ticked.length ? colors.ink2 : colors.faint }}>
              Dismiss
            </Text>
          </Pressable>
          <Pressable onPress={addTicked} disabled={!ticked.length} className="flex-[2] items-center rounded-lg py-3" style={{ backgroundColor: colors.brand, opacity: ticked.length ? 1 : 0.4 }}>
            <Text className="font-semibold text-on-brand">{ticked.length ? `Add ${ticked.length}` : 'Add'}</Text>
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
          // A debit card posts to its bank account (as in the entry form).
          const id = pickedAccountId(db, picked);
          if (current) edit(current.id, sheet?.kind === 'other' ? { otherAccountId: id } : { accountId: id });
          setSheet(null);
        }}
      />
    </View>
  );
}
