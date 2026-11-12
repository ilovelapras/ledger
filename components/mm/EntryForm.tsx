import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Image, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Ionicons } from '@expo/vector-icons';
import { format } from 'date-fns';
import { displayDate, displayWeekday, fromISO, toISO } from '../../domain/dates';
import { amountCurrency as currencyOfAmount, entryProblem, type EntryField } from '../../domain/entryCheck';
import { FREQ_LABELS, FREQS, type Freq } from '../../domain/recurrence';
import { emptyLine, formToEntries, MODE_TO_KIND, type FormMode, type TxFormValues } from '../../domain/txForm';
import { postingValues, type FriendValues } from '../../domain/split';
import { hasOperator, pressKey } from '../../domain/calc';
import type { Account, ExpenseScope } from '../../domain/types';
import { formatMoney, parseMoney, toDecimalString } from '../../domain/money';
import { myShare, type IncomeKind } from '../../domain/split';
import { addAttachment, listAttachments, removeAttachment } from '../../db/attachments';
import { setStarred } from '../../db/favorites';
import { buildFormContext } from '../../db/formContext';
import { pickedAccountId } from '../../db/moneyAccounts';
import { bookRate } from '../../db/reports';
import { createInstallments, createRepeating } from '../../db/recurrences';
import { setSetting } from '../../db/settings';
import { noteSuggestions } from '../../db/stats';
import { createTransaction, updateTransaction } from '../../db/transactions';
import { useDb, useLedgerQuery, useMutation, useSettings } from '../../hooks/useLedger';
import { deletePhotoFile, PHOTOS_SUPPORTED, pickReceiptPhoto, receiptUri } from '../../utils/photos';
import { Keypad } from './Keypad';
import { PersonSheet, SplitSheet } from './People';
import { AccountSheet, CategorySheet, ChoiceSheet } from './Sheets';
import { PickerField } from './PickerField';
import { Chevron, FooterBar, FormRow, PrimaryButton, showToast } from '../ui';
import { colors } from '../ui/theme';

export interface EntryValues extends TxFormValues, FriendValues {
  time: string;
  repeat: Freq | 'off';
  repeatEnd: string;
  installments: number;
}

const schema = z
  .object({
    mode: z.enum(['payment', 'receipt', 'transfer', 'journal']),
    date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    time: z.string().regex(/^(\d{2}:\d{2})?$/),
    description: z.string().max(200, 'Keep the note under 200 characters'),
    memo: z.string().max(2000),
    repeat: z.string(),
    repeatEnd: z.string(),
    installments: z.number().int().min(1).max(60),
  })
  .passthrough();

type KeypadField = 'amount' | 'sent' | 'received' | 'fee';
type Sheet = 'category' | 'account' | 'from' | 'to' | 'repeat' | 'installments' | 'split' | 'person' | null;

const INCOME_KINDS: { value: IncomeKind; label: string }[] = [
  { value: 'income', label: 'Income' },
  { value: 'refund', label: 'Refund' },
  { value: 'payback', label: 'Paid back' },
];

const MODES: { mode: FormMode; label: string; color: string }[] = [
  { mode: 'receipt', label: 'Income', color: colors.income },
  { mode: 'payment', label: 'Expense', color: colors.expense },
  { mode: 'transfer', label: 'Transfer', color: colors.transfer },
];

interface Props {
  initial: EntryValues;
  editId?: number;
  onSaved: (id: number, again: boolean) => void;
  onOpenPhoto?: (uri: string) => void;
  /** Keep the form in its initial mode (no Income/Expense/Transfer switch or Continue), e.g. paying a card. */
  lockMode?: boolean;
  title?: string;
  /** Shown above the fields. */
  header?: React.ReactNode;
  /** Sets an amount whenever it changes (e.g. the card charges picked on the Pay screen). */
  externalAmount?: { field: 'amount' | 'sent' | 'received'; text: string };
  /** repeat: a new repeating transaction (Repeat can't be Off; the date is when it starts). */
  purpose?: 'repeat';
}

export function EntryForm({ initial, editId, onSaved, onOpenPhoto, lockMode, title, header, externalAmount, purpose }: Props) {
  const db = useDb();
  const mutate = useMutation();
  const { baseCurrency } = useSettings();
  const ctx = useLedgerQuery((d) => buildFormContext(d), []);

  const { control, setValue, getValues, reset, handleSubmit } = useForm<EntryValues>({
    defaultValues: initial,
    resolver: zodResolver(schema) as never,
  });
  const v = useWatch({ control }) as EntryValues;
  const [sheet, setSheet] = useState<Sheet>(null);
  // New entries open on the amount (a transfer's is "sent"); edits and prefilled forms (Pay card) start closed.
  const [keypad, setKeypad] = useState<KeypadField | null>(editId || lockMode ? null : initial.mode === 'transfer' ? 'sent' : 'amount');
  const [photos, setPhotos] = useState<string[]>([]);
  // Photos picked for a new entry are copied into the app straight away: delete them if it is never saved.
  const unsavedPhotos = useRef<string[]>([]);
  useEffect(() => () => unsavedPhotos.current.forEach(deletePhotoFile), []);
  // New entries can be starred before saving (saved ones use the ☆ on their own page).
  const [starred, setStarredNew] = useState(false);

  const acc = (id: number | null | undefined): Account | undefined => (id != null ? ctx.accounts.get(id) : undefined);
  // A bank account can hold several currencies: name the currency unless it is the main one.
  const accountLabel = (a: Account) => (a.currency !== baseCurrency ? `${a.name} · ${a.currency}` : a.name);
  const money = acc(v.moneyAccountId);
  const category = acc(v.lines?.[0]?.accountId);
  const from = acc(v.fromId);
  const to = acc(v.toId);
  const isTransfer = v.mode === 'transfer';
  const incomeKind: IncomeKind = v.mode === 'receipt' ? v.incomeKind ?? 'income' : 'income';
  const payback = incomeKind === 'payback';
  const person = payback ? acc(v.fromId) : undefined;
  const splits = v.mode === 'payment' ? v.splits ?? [] : [];
  const modeColor = MODES.find((m) => m.mode === v.mode)?.color ?? colors.transfer;
  const amountCurrency = currencyOfAmount(v, ctx);

  // Prefill the average book rate when money comes from a foreign-currency account.
  useEffect(() => {
    const src = isTransfer ? from : money;
    const field = isTransfer ? 'fromRate' : 'rate';
    if (src && src.currency !== baseCurrency && !getValues(field)) {
      const r = bookRate(db, src.id, getValues('date'));
      if (r) setValue(field, r);
    }
  }, [money?.id, from?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (externalAmount) setAmountText(externalAmount.field, externalAmount.text);
  }, [externalAmount?.field, externalAmount?.text]); // eslint-disable-line react-hooks/exhaustive-deps

  // What the entry still needs (null: it can be saved), and which row that is.
  const problem = useMemo(() => entryProblem(v, ctx), [v, ctx]);
  const check = problem?.message ?? null;

  // Notes typed before that match what is being typed (offered under the Note row while it is being edited).
  const [suggesting, setSuggesting] = useState(false);
  const noteKind = payback ? 'transfer' : v.mode === 'journal' ? 'payment' : v.mode;
  const suggestions = useLedgerQuery((d) => (suggesting ? noteSuggestions(d, noteKind, v.description ?? '') : []), [suggesting, noteKind, v.description]);
  const pickSuggestion = (s: { note: string; category_id: number | null }) => {
    setValue('description', s.note);
    setSuggesting(false);
    // Fill the category it was last saved under, unless one is already chosen.
    const wanted = v.mode === 'receipt' && incomeKind !== 'refund' ? 'income' : 'expense';
    const cat = acc(s.category_id);
    if (!isTransfer && !payback && !category && cat?.is_active && cat.type === wanted) setValue('lines.0.accountId', cat.id);
  };

  const setMode = (mode: FormMode) => {
    if (editId || mode === v.mode) return;
    const cur = getValues();
    reset({
      ...cur,
      mode,
      lines: [emptyLine(mode === 'receipt' ? 'cr' : 'dr')],
      fromId: mode === 'transfer' ? cur.moneyAccountId : cur.fromId,
      sent: mode === 'transfer' ? cur.lines[0]?.amount ?? '' : cur.sent,
      installments: 1,
      splits: [],
      incomeKind: 'income',
    });
  };

  /** Income / Refund / Paid back: changes what the money in is set against (an income or expense category, or a friend). */
  const setIncomeKind = (k: IncomeKind) => {
    if (k === incomeKind) return;
    setValue('incomeKind', k);
    setValue('lines.0.accountId', null);
    setValue('fromId', null);
    if (k === 'payback') {
      setValue('repeat', 'off');
      setSheet('person');
    }
  };

  const amountText = (field: KeypadField) =>
    field === 'amount' ? v.lines?.[0]?.amount ?? '' : (v[field] as string) ?? '';
  const setAmountText = (field: KeypadField, text: string) =>
    field === 'amount' ? setValue('lines.0.amount', text) : setValue(field, text);

  /** Close (or switch) the keypad, finishing any pending "10+5" calculation first. */
  const openKeypad = (next: KeypadField | null) => {
    if (keypad) {
      const text = amountText(keypad);
      if (hasOperator(text)) {
        const cur = keypad === 'received' ? to?.currency ?? baseCurrency : amountCurrency;
        setAmountText(keypad, pressKey(text, '=', cur));
      }
    }
    if (next) setSuggesting(false);
    setKeypad(next);
  };

  /** Open whatever the entry still needs: the sheet for a missing choice, the keypad for a missing amount. */
  const openMissing = (field: EntryField | null) => {
    if (!field) return;
    if (field === 'amount') return openKeypad(isTransfer ? 'sent' : 'amount');
    openKeypad(null);
    setSheet(field);
  };

  const save = (again: boolean) =>
    handleSubmit(
      (values) => {
        const id = mutate((d) => {
          const posting = postingValues(values, amountCurrency);
          const entries = formToEntries(posting, buildFormContext(d));
          const input = {
            date: values.date,
            time: values.time || null,
            kind: MODE_TO_KIND[posting.mode],
            description: values.description,
            memo: values.memo,
            scope: values.scope,
            entries,
          };
          let txId: number;
          if (editId) {
            updateTransaction(d, editId, input);
            txId = editId;
          } else if (values.mode === 'payment' && values.installments > 1) {
            txId = createInstallments(d, values, values.installments);
          } else if (values.repeat !== 'off') {
            txId = createRepeating(d, values, values.repeat, values.repeatEnd || null);
          } else {
            txId = createTransaction(d, input);
          }
          for (const uri of photos) addAttachment(d, txId, uri);
          if (starred && !editId) setStarred(d, txId, true);
          // Remember choices for the next entry, like Money Manager.
          if (values.mode !== 'transfer' && values.moneyAccountId) setSetting(d, 'last_money_account', String(values.moneyAccountId));
          return txId;
        });
        if (id == null) return;
        unsavedPhotos.current = [];
        showToast(editId ? 'Changes saved' : again ? 'Saved. Add the next one.' : 'Saved');
        if (again) {
          const keep = getValues();
          reset({
            ...keep,
            lines: [emptyLine(keep.mode === 'receipt' ? 'cr' : 'dr')],
            sent: '',
            received: '',
            fee: '',
            description: '',
            memo: '',
            repeat: 'off',
            repeatEnd: '',
            installments: 1,
            splits: [],
          });
          setPhotos([]);
          setStarredNew(false);
          setKeypad('amount');
        }
        onSaved(id, again);
      },
      () => Alert.alert('Check the entry', 'Some fields are not valid.')
    )();

  // Saved transactions keep photos in the database; new ones hold them until Save.
  const saved = useLedgerQuery((d) => (editId ? listAttachments(d, editId) : []), [editId]);
  const addPhoto = async (source: 'camera' | 'library') => {
    const uri = await pickReceiptPhoto(source);
    if (!uri) return;
    if (editId) mutate((d) => addAttachment(d, editId, uri));
    else {
      unsavedPhotos.current = [...unsavedPhotos.current, uri];
      setPhotos((p) => [...p, uri]);
    }
  };
  const removeSaved = (id: number) =>
    Alert.alert('Remove photo?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          const uri = mutate((d) => removeAttachment(d, id));
          if (uri) deletePhotoFile(uri);
        },
      },
    ]);

  return (
    <View className="flex-1 bg-surface">
      <Stack.Screen
        options={{
          ...(title ? { title } : editId ? {} : { title: MODES.find((m) => m.mode === v.mode)?.label ?? 'New' }),
          ...(editId || lockMode
            ? {}
            : {
                headerRight: () => (
                  <Pressable onPress={() => setStarredNew((x) => !x)} hitSlop={10} className="px-2" accessibilityLabel={starred ? 'Remove from favourites' : 'Add to favourites'}>
                    <Ionicons name={starred ? 'star' : 'star-outline'} size={22} color={starred ? colors.star : colors.ink} />
                  </Pressable>
                ),
              }),
        }}
      />
      {lockMode ? null : (
        <View className="flex-row gap-2 px-4 pb-2 pt-3">
          {MODES.map((m) => {
            const on = v.mode === m.mode;
            return (
              <Pressable
                key={m.mode}
                disabled={!!editId && !on}
                onPress={() => setMode(m.mode)}
                className="min-h-[44px] flex-1 items-center justify-center rounded-lg border"
                style={{ borderColor: on ? m.color : colors.line, backgroundColor: on ? `${m.color}12` : colors.surface, opacity: editId && !on ? 0.4 : 1 }}
                accessibilityRole="tab"
                accessibilityState={{ selected: on, disabled: !!editId && !on }}
              >
                <Text className="text-sm font-semibold" style={{ color: on ? m.color : colors.muted }}>
                  {m.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* iPhone: scroll the focused note / description above the keyboard. */}
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingBottom: 24 }}>
        {header}
        {v.mode === 'receipt' && !lockMode ? (
          <View className="px-4 pb-1 pt-1">
            <View className="flex-row rounded-lg bg-surface-3 p-0.5">
              {INCOME_KINDS.map((k) => {
                const on = incomeKind === k.value;
                // A saved payback is a transfer, so an income or refund can't become one (and back) in place.
                const disabled = !!editId && (k.value === 'payback') !== payback;
                return (
                  <Pressable
                    key={k.value}
                    onPress={() => setIncomeKind(k.value)}
                    disabled={disabled}
                    className="min-h-[40px] flex-1 items-center justify-center rounded-md"
                    style={{ backgroundColor: on ? colors.surface : 'transparent', opacity: disabled ? 0.4 : 1 }}
                    accessibilityRole="tab"
                    accessibilityState={{ selected: on, disabled }}
                  >
                    <Text className="text-[13px] font-medium" style={{ color: on ? colors.income : colors.muted }}>
                      {k.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
            <Text className="mt-1 text-xs text-muted">
              {incomeKind === 'refund'
                ? 'Money back for something you bought: it lowers that spending instead of counting as income.'
                : payback
                  ? 'A friend paying back what they owe you: not income.'
                  : 'Money you earned or were given (salary, gifts).'}
            </Text>
          </View>
        ) : null}
        <FormRow label={purpose === 'repeat' ? 'Starts' : 'Date'}>
          <View className="flex-1 flex-row items-center justify-end gap-3">
            <PickerField
              mode="date"
              value={fromISO(v.date)}
              label={displayWeekday(v.date)}
              onChange={(d) => setValue('date', toISO(d))}
            />
            {v.time ? (
              <PickerField mode="time" value={timeToDate(v.time)} label={v.time} onChange={(d) => setValue('time', format(d, 'HH:mm'))} />
            ) : (
              <Pressable onPress={() => setValue('time', format(new Date(), 'HH:mm'))} hitSlop={12} accessibilityRole="button" accessibilityLabel="Add a time">
                <Text className="text-sm text-muted">+ time</Text>
              </Pressable>
            )}
          </View>
        </FormRow>

        {isTransfer ? (
          <>
            <PickRow label="From" value={from && accountLabel(from)} onPress={() => setSheet('from')} missing={problem?.field === 'from'} />
            <PickRow label="To" value={to && accountLabel(to)} onPress={() => setSheet('to')} missing={problem?.field === 'to'} />
          </>
        ) : (
          <>
            {payback ? (
              <PickRow label="From" value={person?.name} onPress={() => setSheet('person')} missing={problem?.field === 'person'} />
            ) : null}
            <PickRow label={payback ? 'Into' : 'Account'} value={money && accountLabel(money)} onPress={() => setSheet('account')} missing={problem?.field === 'account'} />
            {payback ? null : (
              <PickRow
                label="Category"
                value={category ? `${category.icon ?? ''} ${parentName(category, ctx.accounts)}${category.name}` : undefined}
                onPress={() => setSheet('category')}
                missing={problem?.field === 'category'}
              />
            )}
            {v.mode === 'payment' || incomeKind === 'refund' ? (
              <FormRow label="For">
                <ScopeToggle value={v.scope ?? 'personal'} onChange={(s) => setValue('scope', s)} />
              </FormRow>
            ) : null}
            {v.mode === 'payment' && v.installments <= 1 && v.repeat === 'off' && !lockMode ? (
              <PickRow
                label="Split"
                value={
                  splits.length
                    ? `${splits.map((x) => acc(x.personId)?.name ?? '?').join(', ')} · your share ${formatMoney(
                        myShare(parseMoney(v.lines?.[0]?.amount || '0', amountCurrency) ?? 0, splits, amountCurrency),
                        amountCurrency
                      )}`
                    : 'Not split'
                }
                onPress={() => {
                  openKeypad(null);
                  setSheet('split');
                }}
              />
            ) : null}
          </>
        )}

        <AmountRow
          label={isTransfer && from && to && from.currency !== to.currency ? `Sent (${from.currency})` : 'Amount'}
          text={amountText(isTransfer ? 'sent' : 'amount')}
          currency={amountCurrency}
          color={modeColor}
          active={keypad === (isTransfer ? 'sent' : 'amount')}
          onPress={() => openKeypad(isTransfer ? 'sent' : 'amount')}
        />
        {isTransfer && from && to && from.currency !== to.currency ? (
          <AmountRow
            label={`Received (${to.currency})`}
            text={amountText('received')}
            currency={to.currency}
            color={modeColor}
            active={keypad === 'received'}
            onPress={() => openKeypad('received')}
          />
        ) : null}
        {isTransfer ? (
          <AmountRow
            label="Fees"
            text={amountText('fee')}
            currency={from?.currency ?? baseCurrency}
            color={colors.expense}
            active={keypad === 'fee'}
            onPress={() => openKeypad('fee')}
          />
        ) : null}

        {!isTransfer && money && money.currency !== baseCurrency ? (
          <RateRow control={control} name="rate" label={`1 ${money.currency} = ? ${baseCurrency}`} />
        ) : null}
        {isTransfer && from && from.currency !== baseCurrency ? (
          <RateRow control={control} name="fromRate" label={`1 ${from.currency} = ? ${baseCurrency}`} />
        ) : null}
        {isTransfer && from && to && to.currency !== baseCurrency && from.currency !== baseCurrency && from.currency !== to.currency ? (
          <RateRow control={control} name="toRate" label={`1 ${to.currency} = ? ${baseCurrency}`} />
        ) : null}

        <FormRow label="Note">
          <Controller
            control={control}
            name="description"
            render={({ field }) => (
              <TextInput
                value={field.value}
                onChangeText={(t) => {
                  field.onChange(t);
                  setSuggesting(true);
                }}
                onFocus={() => {
                  openKeypad(null);
                  setSuggesting(true);
                }}
                // Web (a real keyboard): Enter in the note saves the entry.
                onSubmitEditing={Platform.OS === 'web' ? () => (problem ? openMissing(problem.field) : save(false)) : undefined}
                maxLength={200}
                placeholder="e.g. Lunch with team"
                placeholderTextColor={colors.faint}
                className="flex-1 text-right text-base text-ink"
              />
            )}
          />
        </FormRow>
        {suggestions.length ? (
          <View className="flex-row flex-wrap justify-end gap-2 border-b border-hairline px-4 py-2">
            {suggestions.map((s) => {
              const cat = acc(s.category_id);
              return (
                <Pressable
                  key={s.note}
                  onPress={() => pickSuggestion(s)}
                  hitSlop={{ top: 4, bottom: 4 }}
                  className="h-9 max-w-full flex-row items-center rounded-full bg-surface-3 px-3 active:bg-line"
                  accessibilityRole="button"
                  accessibilityLabel={`Use note ${s.note}`}
                >
                  <Text numberOfLines={1} className="flex-shrink text-sm text-ink-2">
                    {cat?.icon ? `${cat.icon} ` : ''}
                    {s.note}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}

        {!editId ? (
          <>
            <PickRow
              label="Repeat"
              value={v.repeat === 'off' ? 'Off' : FREQ_LABELS[v.repeat as Freq]}
              onPress={() => setSheet('repeat')}
              disabled={v.installments > 1 || splits.length > 0 || payback}
            />
            {v.repeat !== 'off' ? (
              <FormRow label="Until">
                {v.repeatEnd ? (
                  <View className="flex-row items-center gap-3">
                    <PickerField
                      mode="date"
                      value={fromISO(v.repeatEnd)}
                      label={displayDate(v.repeatEnd)}
                      onChange={(d) => setValue('repeatEnd', toISO(d))}
                    />
                    <Pressable onPress={() => setValue('repeatEnd', '')} hitSlop={8}>
                      <Ionicons name="close-circle" size={18} color={colors.muted} />
                    </Pressable>
                  </View>
                ) : (
                  <Pressable onPress={() => setValue('repeatEnd', v.date)}>
                    <Text className="text-base text-muted">No end date</Text>
                  </Pressable>
                )}
              </FormRow>
            ) : null}
            {v.mode === 'payment' && money?.grp === 'card' ? (
              <PickRow
                label="Instalments"
                value={v.installments > 1 ? `${v.installments} months` : 'One-time'}
                onPress={() => setSheet('installments')}
                disabled={v.repeat !== 'off' || splits.length > 0}
              />
            ) : null}
          </>
        ) : null}

        <View className="border-b border-hairline px-4 py-3">
          <Controller
            control={control}
            name="memo"
            render={({ field }) => (
              <TextInput
                value={field.value}
                onChangeText={field.onChange}
                onFocus={() => {
                  openKeypad(null);
                  setSuggesting(false);
                }}
                maxLength={2000}
                placeholder="Description"
                placeholderTextColor={colors.faint}
                multiline
                className="min-h-[56px] text-base text-ink"
              />
            )}
          />
          {PHOTOS_SUPPORTED ? (
            <View className="mt-2 flex-row flex-wrap items-center gap-3">
              <Pressable onPress={() => addPhoto('camera')} hitSlop={8} accessibilityLabel="Take photo">
                <Ionicons name="camera-outline" size={24} color={colors.muted} />
              </Pressable>
              <Pressable onPress={() => addPhoto('library')} hitSlop={8} accessibilityLabel="Choose photo">
                <Ionicons name="image-outline" size={24} color={colors.muted} />
              </Pressable>
              {saved.map((p) => (
                <Photo key={p.id} uri={receiptUri(p.uri)} onOpen={onOpenPhoto} onRemove={() => removeSaved(p.id)} />
              ))}
              {photos.map((uri) => (
                <Photo
                  key={uri}
                  uri={receiptUri(uri)}
                  onOpen={onOpenPhoto}
                  onRemove={() => {
                    deletePhotoFile(uri);
                    unsavedPhotos.current = unsavedPhotos.current.filter((x) => x !== uri);
                    setPhotos((p) => p.filter((x) => x !== uri));
                  }}
                />
              ))}
            </View>
          ) : null}
        </View>
      </ScrollView>

      {keypad ? (
        <Keypad
          value={amountText(keypad)}
          currency={keypad === 'received' ? to?.currency ?? baseCurrency : amountCurrency}
          onChange={(t) => setAmountText(keypad, t)}
          onDone={() => openKeypad(null)}
          onSave={problem ? undefined : () => save(false)}
          saveColor={modeColor}
          hint={check ?? undefined}
        />
      ) : (
        <FooterBar>
          {check ? (
            <Text className="pb-2 text-sm text-muted" accessibilityLiveRegion="polite">
              {check}
            </Text>
          ) : null}
          <View className="flex-row gap-3">
            {/* Incomplete: Save is dimmed, and tapping it opens what is missing. */}
            <PrimaryButton
              label="Save"
              onPress={() => (problem ? openMissing(problem.field) : save(false))}
              dimmed={!!problem}
              accessibilityHint={check ?? undefined}
              color={modeColor}
              className="flex-[2]"
            />
            {!editId && !lockMode && !purpose ? (
              <Pressable
                disabled={!!problem}
                onPress={() => save(true)}
                accessibilityRole="button"
                accessibilityLabel="Save and add another"
                accessibilityState={{ disabled: !!problem }}
                className="min-h-[48px] flex-1 items-center justify-center rounded-lg border border-line-strong"
                style={{ opacity: problem ? 0.4 : 1 }}
              >
                <Text className="text-base font-semibold text-ink">Continue</Text>
              </Pressable>
            ) : null}
          </View>
        </FooterBar>
      )}

      <CategorySheet
        visible={sheet === 'category'}
        type={v.mode === 'receipt' && incomeKind !== 'refund' ? 'income' : 'expense'}
        onClose={() => setSheet(null)}
        onPick={(id) => {
          setValue('lines.0.accountId', id);
          setSheet(null);
          if (!amountText('amount')) setKeypad('amount');
        }}
      />
      <SplitSheet
        visible={sheet === 'split'}
        total={parseMoney(v.lines?.[0]?.amount || '0', amountCurrency) ?? 0}
        currency={amountCurrency}
        splits={splits}
        onClose={() => setSheet(null)}
        onChange={(next) => setValue('splits', next)}
      />
      <PersonSheet
        visible={sheet === 'person'}
        onClose={() => setSheet(null)}
        onPick={(p) => {
          setValue('fromId', p.id);
          // Default to what they owe you.
          if (p.balance > 0 && !amountText('amount')) setAmountText('amount', toDecimalString(p.balance, p.currency));
          setSheet(null);
        }}
      />
      <AccountSheet
        visible={sheet === 'account' || sheet === 'from' || sheet === 'to'}
        title={sheet === 'from' ? 'From' : sheet === 'to' ? 'To' : 'Account'}
        exclude={sheet === 'to' ? v.fromId : sheet === 'from' ? v.toId : null}
        onClose={() => setSheet(null)}
        onPick={(picked) => {
          // A debit card posts to its bank account (see pickedAccountId).
          const id = pickedAccountId(db, picked);
          if (sheet === 'account') setValue('moneyAccountId', id);
          if (sheet === 'from') setValue('fromId', id);
          if (sheet === 'to') setValue('toId', id);
          setSheet(null);
        }}
      />
      <ChoiceSheet
        visible={sheet === 'repeat'}
        title="Repeat"
        value={v.repeat}
        options={[...(purpose === 'repeat' ? [] : [{ value: 'off', label: 'Off' }]), ...FREQS.map((f) => ({ value: f, label: FREQ_LABELS[f] }))]}
        onClose={() => setSheet(null)}
        onPick={(f) => {
          setValue('repeat', f as EntryValues['repeat']);
          setSheet(null);
        }}
      />
      <ChoiceSheet
        visible={sheet === 'installments'}
        title="Instalments"
        value={v.installments}
        options={[1, 2, 3, 4, 5, 6, 9, 10, 12, 18, 24, 36].map((n) => ({
          value: n,
          label: n === 1 ? 'One-time payment' : `${n} months`,
          sub: n > 1 ? 'Split into equal monthly expenses on this credit card' : undefined,
        }))}
        onClose={() => setSheet(null)}
        onPick={(n) => {
          setValue('installments', n);
          setSheet(null);
        }}
      />
    </View>
  );
}

function timeToDate(time: string): Date {
  const d = new Date();
  if (/^\d{2}:\d{2}$/.test(time)) d.setHours(Number(time.slice(0, 2)), Number(time.slice(3)), 0, 0);
  return d;
}

function parentName(a: Account, accounts: Map<number, Account>): string {
  const p = a.parent_id != null ? accounts.get(a.parent_id) : undefined;
  return p ? `${p.name} › ` : '';
}

const SCOPES: { value: ExpenseScope; label: string; icon: 'person-outline' | 'home-outline' }[] = [
  { value: 'personal', label: 'Personal', icon: 'person-outline' },
  { value: 'household', label: 'Household', icon: 'home-outline' },
];

/** Personal / Household: the chosen one is filled in. */
function ScopeToggle({ value, onChange }: { value: ExpenseScope; onChange: (s: ExpenseScope) => void }) {
  return (
    <View className="flex-row overflow-hidden rounded-lg border border-brand" accessibilityRole="radiogroup">
      {SCOPES.map((s) => {
        const on = s.value === value;
        return (
          <Pressable
            key={s.value}
            onPress={() => onChange(s.value)}
            hitSlop={{ top: 4, bottom: 4 }}
            className={`h-9 flex-row items-center px-3 ${on ? 'bg-brand' : 'bg-surface'}`}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
          >
            <Ionicons name={s.icon} size={14} color={on ? colors.onBrand : colors.brand} />
            <Text className={`ml-1 text-sm font-medium ${on ? 'text-on-brand' : 'text-brand'}`}>{s.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** A receipt photo: tap to view it, × to remove it. */
function Photo({ uri, onOpen, onRemove }: { uri: string; onOpen?: (uri: string) => void; onRemove: () => void }) {
  return (
    <View>
      <Pressable onPress={() => onOpen?.(uri)} accessibilityRole="imagebutton" accessibilityLabel="Receipt photo">
        <Image source={{ uri }} style={{ width: 48, height: 48, borderRadius: 6 }} />
      </Pressable>
      <Pressable
        onPress={onRemove}
        hitSlop={10}
        accessibilityRole="button"
        accessibilityLabel="Remove photo"
        className="absolute -right-2 -top-2 h-6 w-6 items-center justify-center rounded-full bg-ink"
      >
        <Ionicons name="close" size={14} color={colors.onBrand} />
      </Pressable>
    </View>
  );
}

/** A row that opens a sheet. `missing`: this is what the entry needs next, so its "Choose" stands out. */
function PickRow({ label, value, onPress, disabled, missing }: { label: string; value?: string; onPress: () => void; disabled?: boolean; missing?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${value ?? 'not chosen'}`}
      accessibilityState={{ disabled: !!disabled }}
      className="active:bg-surface-2"
      style={{ opacity: disabled ? 0.4 : 1 }}
    >
      <FormRow label={label}>
        <Text numberOfLines={1} className={`flex-shrink text-base ${value ? 'text-ink' : missing ? 'font-semibold text-brand' : 'text-muted'}`}>
          {value ?? 'Choose'}
        </Text>
        <Chevron style={{ marginLeft: 6 }} />
      </FormRow>
    </Pressable>
  );
}

function AmountRow({
  label,
  text,
  currency,
  color,
  active,
  onPress,
}: {
  label: string;
  text: string;
  currency: string;
  color: string;
  active: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}: ${text || '0'} ${currency}`}>
      <View className="min-h-[56px] flex-row items-center border-b px-4" style={{ borderColor: active ? color : colors.hairline, borderBottomWidth: active ? 2 : 1 }}>
        <Text className="w-24 text-sm text-muted">{label}</Text>
        <Text className="flex-1 text-right text-2xl font-semibold" style={{ color: text ? color : colors.lineStrong, fontVariant: ['tabular-nums'] }}>
          {text || '0'}
        </Text>
        <Text className="ml-2 text-sm text-muted">{currency}</Text>
      </View>
    </Pressable>
  );
}

function RateRow({ control, name, label }: { control: ReturnType<typeof useForm<EntryValues>>['control']; name: 'rate' | 'fromRate' | 'toRate'; label: string }) {
  return (
    <FormRow label="Rate">
      <Controller
        control={control}
        name={name}
        render={({ field }) => (
          <View className="flex-1 flex-row items-center justify-end gap-2">
            <Text className="text-xs text-muted">{label}</Text>
            <TextInput
              value={field.value}
              onChangeText={field.onChange}
              keyboardType="decimal-pad"
              placeholder="1.00"
              placeholderTextColor={colors.faint}
              className="w-24 text-right text-base text-ink"
            />
          </View>
        )}
      />
    </FormRow>
  );
}
