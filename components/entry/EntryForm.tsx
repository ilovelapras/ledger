import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack } from 'expo-router';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { format } from 'date-fns';
import { displayWeekday, fromISO, toISO } from '../../domain/dates';
import { amountCurrency as currencyOfAmount, entryProblem, type EntryField } from '../../domain/entryCheck';
import { type FormMode } from '../../domain/txForm';
import { groupInfo } from '../../domain/accountGroups';
import { resetForNext, switchMode, type EntryValues } from '../../domain/entryValues';
import { saveEntry } from '../../db/entryForm';
import { myShare, type IncomeKind } from '../../domain/split';
import { hasOperator, pressKey } from '../../domain/calc';
import type { Account, ExpenseScope } from '../../domain/types';
import { formatMoney, parseMoney } from '../../domain/money';
import { addAttachment, listAttachments, removeAttachment } from '../../db/attachments';
import { buildFormContext } from '../../db/formContext';
import { bookRate } from '../../db/reports';
import { noteSuggestions } from '../../db/stats';
import { useDb, useLedgerQuery, useMutation, useSettings } from '../../hooks/useLedger';
import { useEnterKey } from '../../hooks/useEnterKey';
import { deletePhotoFile, pickReceiptPhoto } from '../../services/photos';
import { FooterBar, FormRow, HeaderAction, PickerField, PickRow, PrimaryButton, Segmented, showToast } from '../ui';
import { colors } from '../ui/theme';
import { AmountRow, RateRow } from './AmountRows';
import { EntrySheets, type EntrySheet } from './EntrySheets';
import { Keypad } from './Keypad';
import { IncomeKindTabs, modeColor as colorOfMode, modeLabel, ModeTabs } from './ModeTabs';
import { NoteField, type NoteSuggestion } from './NoteField';
import { PhotoStrip } from './PhotoStrip';
import { RepeatFields } from './RepeatFields';

export type { EntryValues };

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

const SCOPES: { value: ExpenseScope; label: string; icon: 'person-outline' | 'home-outline' }[] = [
  { value: 'personal', label: 'Personal', icon: 'person-outline' },
  { value: 'household', label: 'Household', icon: 'home-outline' },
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

/**
 * Money Manager's entry screen: Income [Income / Refund / Paid back] / Expense [Split] / Transfer, the keypad,
 * the category grid, repeat, instalments and photos. What an entry still needs comes from domain/entryCheck.ts;
 * saving is db/entryForm.ts; the pieces of the screen are the other files in this folder.
 */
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
  const [sheet, setSheet] = useState<EntrySheet>(null);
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
  const modeColor = colorOfMode(v.mode);
  const amountCurrency = currencyOfAmount(v, ctx);
  const twoCurrencies = isTransfer && !!from && !!to && from.currency !== to.currency;

  // Prefill the average book rate when money comes from a foreign-currency account.
  useEffect(() => {
    const src = isTransfer ? from : money;
    const field = isTransfer ? 'fromRate' : 'rate';
    if (src && src.currency !== baseCurrency && !getValues(field)) {
      const r = bookRate(db, src.id, getValues('date'));
      if (r) setValue(field, r);
    }
  }, [money?.id, from?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  // What the entry still needs (null: it can be saved), and which row that is.
  const problem = useMemo(() => entryProblem(v, ctx), [v, ctx]);
  const check = problem?.message ?? null;

  // Notes typed before that match what is being typed (offered under the Note row while it is being edited).
  const [suggesting, setSuggesting] = useState(false);
  const noteKind = payback ? 'transfer' : v.mode === 'journal' ? 'payment' : v.mode;
  const suggestions = useLedgerQuery((d) => (suggesting ? noteSuggestions(d, noteKind, v.description ?? '') : []), [suggesting, noteKind, v.description]);
  const pickSuggestion = (s: NoteSuggestion) => {
    setValue('description', s.note);
    setSuggesting(false);
    // Fill the category it was last saved under, unless one is already chosen.
    const wanted = v.mode === 'receipt' && incomeKind !== 'refund' ? 'income' : 'expense';
    const cat = acc(s.category_id);
    if (!isTransfer && !payback && !category && cat?.is_active && cat.type === wanted) setValue('lines.0.accountId', cat.id);
  };

  const setMode = (mode: FormMode) => {
    if (editId || mode === v.mode) return;
    reset(switchMode(getValues(), mode));
    // An open keypad follows the amount to the row the new mode shows (a transfer's is "Sent").
    if (keypad) setKeypad(mode === 'transfer' ? 'sent' : 'amount');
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

  const amountText = (field: KeypadField) => (field === 'amount' ? v.lines?.[0]?.amount ?? '' : (v[field] as string) ?? '');
  const setAmountText = (field: KeypadField, text: string) => (field === 'amount' ? setValue('lines.0.amount', text) : setValue(field, text));

  useEffect(() => {
    if (externalAmount) setAmountText(externalAmount.field, externalAmount.text);
  }, [externalAmount?.field, externalAmount?.text]); // eslint-disable-line react-hooks/exhaustive-deps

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
        const id = mutate((d) => saveEntry(d, values, { editId, photos, starred }));
        if (id == null) return;
        unsavedPhotos.current = [];
        showToast(editId ? 'Changes saved' : again ? 'Saved. Add the next one.' : 'Saved');
        if (again) {
          reset(resetForNext(getValues()));
          setPhotos([]);
          setStarredNew(false);
          setKeypad('amount');
        }
        onSaved(id, again);
      },
      () => Alert.alert('Check the entry', 'Some fields are not valid.')
    )();
  const saveOrOpenMissing = () => (problem ? openMissing(problem.field) : save(false));

  // Web keyboards: Enter saves (or opens what is still missing), like tapping Save.
  useEnterKey(saveOrOpenMissing);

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
  const removePicked = (uri: string) => {
    deletePhotoFile(uri);
    unsavedPhotos.current = unsavedPhotos.current.filter((x) => x !== uri);
    setPhotos((p) => p.filter((x) => x !== uri));
  };

  return (
    <View className="flex-1 bg-surface">
      <Stack.Screen
        options={{
          ...(title ? { title } : editId ? {} : { title: modeLabel(v.mode) ?? 'New' }),
          ...(editId || lockMode
            ? {}
            : {
                headerRight: () => (
                  <HeaderAction
                    onPress={() => setStarredNew((x) => !x)}
                    label={starred ? 'Remove from favourites' : 'Add to favourites'}
                    icon={starred ? 'star' : 'star-outline'}
                    size={22}
                    color={starred ? colors.star : colors.ink}
                  />
                ),
              }),
        }}
      />
      {lockMode ? null : <ModeTabs mode={v.mode} onChange={setMode} locked={!!editId} />}

      {/* iPhone: scroll the focused note / description above the keyboard. */}
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingBottom: 24 }}>
        {header}
        {v.mode === 'receipt' && !lockMode ? <IncomeKindTabs value={incomeKind} onChange={setIncomeKind} locked={!!editId} /> : null}
        <FormRow label={purpose === 'repeat' ? 'Starts' : 'Date'}>
          <View className="flex-1 flex-row items-center justify-end gap-3">
            <PickerField mode="date" value={fromISO(v.date)} label={displayWeekday(v.date)} onChange={(d) => setValue('date', toISO(d))} />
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
            {payback ? <PickRow label="From" value={person?.name} onPress={() => setSheet('person')} missing={problem?.field === 'person'} /> : null}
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
                <Segmented fill={false} options={SCOPES} value={v.scope ?? 'personal'} onChange={(s) => setValue('scope', s)} />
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
          label={twoCurrencies ? `Sent (${from!.currency})` : 'Amount'}
          text={amountText(isTransfer ? 'sent' : 'amount')}
          currency={amountCurrency}
          color={modeColor}
          active={keypad === (isTransfer ? 'sent' : 'amount')}
          onPress={() => openKeypad(isTransfer ? 'sent' : 'amount')}
        />
        {twoCurrencies ? (
          <AmountRow
            label={`Received (${to!.currency})`}
            text={amountText('received')}
            currency={to!.currency}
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

        {!isTransfer && money && money.currency !== baseCurrency ? <RateRow control={control} name="rate" label={`1 ${money.currency} = ? ${baseCurrency}`} /> : null}
        {isTransfer && from && from.currency !== baseCurrency ? <RateRow control={control} name="fromRate" label={`1 ${from.currency} = ? ${baseCurrency}`} /> : null}
        {isTransfer && from && to && to.currency !== baseCurrency && from.currency !== baseCurrency && from.currency !== to.currency ? (
          <RateRow control={control} name="toRate" label={`1 ${to.currency} = ? ${baseCurrency}`} />
        ) : null}

        <NoteField
          control={control}
          suggestions={suggestions}
          iconOf={(id) => acc(id)?.icon}
          onFocus={() => {
            openKeypad(null);
            setSuggesting(true);
          }}
          onType={() => setSuggesting(true)}
          // Web (a real keyboard): Enter in the note saves the entry.
          onSubmit={Platform.OS === 'web' ? saveOrOpenMissing : undefined}
          onPick={pickSuggestion}
        />

        {!editId ? (
          <RepeatFields
            repeat={v.repeat}
            repeatEnd={v.repeatEnd}
            date={v.date}
            installments={v.installments}
            repeatDisabled={v.installments > 1 || splits.length > 0 || payback}
            showInstallments={v.mode === 'payment' && groupInfo(money?.grp).hasStatement}
            installmentsDisabled={v.repeat !== 'off' || splits.length > 0}
            onRepeat={() => setSheet('repeat')}
            onInstallments={() => setSheet('installments')}
            onRepeatEnd={(iso) => setValue('repeatEnd', iso)}
          />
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
          <PhotoStrip saved={saved} picked={photos} onAdd={addPhoto} onOpen={onOpenPhoto} onRemoveSaved={removeSaved} onRemovePicked={removePicked} />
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
            <PrimaryButton label="Save" onPress={saveOrOpenMissing} dimmed={!!problem} accessibilityHint={check ?? undefined} color={modeColor} className="flex-[2]" />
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

      <EntrySheets
        sheet={sheet}
        onClose={() => setSheet(null)}
        v={v}
        setValue={setValue}
        amountCurrency={amountCurrency}
        hasAmount={!!amountText('amount')}
        onCategoryPicked={() => {
          if (!amountText('amount')) setKeypad('amount');
        }}
        purpose={purpose}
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
