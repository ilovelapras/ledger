import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { subDays } from 'date-fns';
import { SG_BANKS, type BankBrand } from '../../domain/banks';
import { today, toISO } from '../../domain/dates';
import { formatMoney } from '../../domain/money';
import { listBanks } from '../../db/banks';
import { listCategories, mostUsedCategories, type CategoryType } from '../../db/categories';
import { accountPickSections, type MoneyAccount } from '../../db/moneyAccounts';
import { groupInfo } from '../../domain/accountGroups';
import { useLedgerQuery, useSettings } from '../../hooks/useLedger';
import { COLUMN_WIDTH } from '../Providers';
import { SectionLabel } from '../ui';
import { colors } from '../ui/theme';
import { AccountIcon, BankLogo } from './AccountIcon';

export function BottomSheet({
  visible,
  title,
  onClose,
  right,
  children,
}: {
  visible: boolean;
  title: string;
  onClose: () => void;
  right?: React.ReactNode;
  children: React.ReactNode;
}) {
  const insets = useSafeAreaInsets();
  return (
    // Web: Escape closes it (onRequestClose).
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      {/* iPhone: the keyboard pushes the sheet up instead of covering its text boxes (split amounts, a new name). */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <Pressable className="flex-1 bg-black/30" onPress={onClose} accessibilityLabel="Close" />
        {/* On a wide screen the sheet is as wide as the app's column, not the window. */}
        <View className="max-h-[70%] w-full self-center rounded-t-2xl bg-surface" style={{ paddingBottom: insets.bottom + 8, maxWidth: COLUMN_WIDTH }}>
          <View className="flex-row items-center justify-between border-b border-line py-1 pl-4 pr-1">
            <Text className="flex-shrink text-base font-semibold text-ink" accessibilityRole="header">
              {title}
            </Text>
            <View className="flex-row items-center gap-2">
              {right}
              <Pressable onPress={onClose} className="h-11 w-11 items-center justify-center" accessibilityRole="button" accessibilityLabel="Close">
                <Ionicons name="close" size={22} color={colors.ink} />
              </Pressable>
            </View>
          </View>
          {children}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

/** How far back "most used" looks, and how many shortcuts it shows (two rows of three). */
const MOST_USED_DAYS = 90;
const MOST_USED = 6;

/**
 * Money Manager category grid: main categories; tapping one with subcategories opens them.
 * Above the grid, the categories used most in the last 90 days (once there are more categories than shortcuts).
 */
export function CategorySheet({
  visible,
  type,
  onClose,
  onPick,
  onEdit,
}: {
  visible: boolean;
  type: CategoryType;
  onClose: () => void;
  onPick: (id: number) => void;
  onEdit?: () => void;
}) {
  const groups = useLedgerQuery((db) => listCategories(db, type), [type]);
  const since = toISO(subDays(new Date(), MOST_USED_DAYS));
  const frequent = useLedgerQuery((db) => (visible ? mostUsedCategories(db, type, since, MOST_USED) : []), [type, since, visible]);
  const [openId, setOpenId] = useState<number | null>(null);
  const open = groups.find((g) => g.category.id === openId);
  const parentOf = (id: number | null) => groups.find((g) => g.category.id === id)?.category;
  const showFrequent = !open && frequent.length >= 2 && groups.length > MOST_USED;
  const pick = (id: number) => {
    setOpenId(null);
    onPick(id);
  };
  const close = () => {
    setOpenId(null);
    onClose();
  };
  return (
    <BottomSheet
      visible={visible}
      title={open ? open.category.name : 'Category'}
      onClose={close}
      right={
        open ? (
          <Pressable onPress={() => setOpenId(null)} className="h-11 justify-center px-2" accessibilityRole="button">
            <Text className="text-sm font-medium text-brand">Back</Text>
          </Pressable>
        ) : onEdit ? (
          <Pressable onPress={onEdit} className="h-11 w-11 items-center justify-center" accessibilityRole="button" accessibilityLabel="Edit categories">
            <Ionicons name="create-outline" size={20} color={colors.ink} />
          </Pressable>
        ) : null
      }
    >
      <ScrollView>
        {showFrequent ? (
          <>
            <SectionLabel className="px-4 pb-1 pt-3">Most used</SectionLabel>
            <View className="flex-row flex-wrap border-t border-hairline">
              {frequent.map((c) => (
                <Tile key={c.id} icon={c.icon ?? parentOf(c.parent_id)?.icon ?? null} label={c.name} sub={parentOf(c.parent_id)?.name} onPress={() => pick(c.id)} />
              ))}
            </View>
            <SectionLabel className="px-4 pb-1 pt-3">All</SectionLabel>
          </>
        ) : null}
        <View className="flex-row flex-wrap border-t border-hairline">
          {open ? (
            <>
              <Tile icon={open.category.icon} label={`All ${open.category.name}`} onPress={() => pick(open.category.id)} />
              {open.subcategories.map((s) => (
                <Tile key={s.id} icon={s.icon} label={s.name} onPress={() => pick(s.id)} />
              ))}
            </>
          ) : (
            groups.map((g) => (
              <Tile
                key={g.category.id}
                icon={g.category.icon}
                label={g.category.name}
                more={g.subcategories.length > 0}
                onPress={() => (g.subcategories.length ? setOpenId(g.category.id) : pick(g.category.id))}
              />
            ))
          )}
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

function Tile({ icon, label, sub, onPress, more }: { icon: string | null; label: string; sub?: string; onPress: () => void; more?: boolean }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={[sub, label, more ? 'has subcategories' : null].filter(Boolean).join(', ')}
      className="w-1/3 items-center border-b border-r border-hairline px-1 py-3 active:bg-surface-2"
    >
      <Text className="text-2xl">{icon ?? '•'}</Text>
      <View className="mt-1 flex-row items-center">
        <Text numberOfLines={1} className="flex-shrink text-[13px] text-ink">
          {label}
        </Text>
        {more ? <Ionicons name="chevron-forward" size={12} color={colors.muted} /> : null}
      </View>
      {sub ? (
        <Text numberOfLines={1} className="text-xs text-muted">
          {sub}
        </Text>
      ) : null}
    </Pressable>
  );
}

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

export type BankPick = { kind: 'bank'; id: number } | { kind: 'brand'; key: string } | { kind: 'other' };

/** Your banks, then the Singapore banks not added yet, then "Other bank". */
export function BankSheet({
  visible,
  value,
  onClose,
  onPick,
}: {
  visible: boolean;
  value: number | null;
  onClose: () => void;
  onPick: (p: BankPick) => void;
}) {
  const banks = useLedgerQuery(listBanks, []);
  const fresh = SG_BANKS.filter((b) => !banks.some((x) => x.logo === b.key));
  return (
    <BottomSheet visible={visible} title="Bank" onClose={onClose}>
      <ScrollView>
        {banks.length ? <SectionLabel className="px-4 pb-1 pt-3">Your banks</SectionLabel> : null}
        <View className="flex-row flex-wrap">
          {banks.map((b) => (
            <BankTile key={b.id} logo={b.logo} label={b.name} on={b.id === value} onPress={() => onPick({ kind: 'bank', id: b.id })} />
          ))}
        </View>
        <SectionLabel className="px-4 pb-1 pt-3">Add a bank</SectionLabel>
        <View className="flex-row flex-wrap">
          {fresh.map((b) => (
            <BankTile key={b.key} logo={b.key} label={b.name} onPress={() => onPick({ kind: 'brand', key: b.key })} />
          ))}
          <BankTile logo={null} label="Other bank" onPress={() => onPick({ kind: 'other' })} />
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

/** Pick a brand (logo) from a catalogue, or none. */
export function BrandSheet({
  visible,
  title,
  brands,
  value,
  noneLabel,
  onClose,
  onPick,
}: {
  visible: boolean;
  title: string;
  brands: readonly BankBrand[];
  value: string | null;
  noneLabel: string;
  onClose: () => void;
  onPick: (key: string | null) => void;
}) {
  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      <ScrollView>
        <View className="flex-row flex-wrap">
          {brands.map((b) => (
            <BankTile key={b.key + b.name} logo={b.key} label={b.name} on={b.key === value} onPress={() => onPick(b.key)} />
          ))}
          <BankTile logo={null} emoji="📈" label={noneLabel} on={value == null} onPress={() => onPick(null)} />
        </View>
      </ScrollView>
    </BottomSheet>
  );
}

/** A logo over its name, three to a row; tinted while chosen. Also used by the Add bank screen. */
export function BankTile({ logo, label, on, emoji, onPress }: { logo: string | null; label: string; on?: boolean; emoji?: string; onPress: () => void }) {
  return (
    <Pressable
      onPress={onPress}
      className={`w-1/3 items-center border-b border-r border-hairline px-1 py-3 active:bg-surface-2 ${on ? 'bg-brand-soft' : ''}`}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: !!on }}
    >
      {emoji ? <Text style={{ fontSize: 26, lineHeight: 34 }}>{emoji}</Text> : <BankLogo logo={logo} size={34} />}
      <Text numberOfLines={1} className={`mt-1 text-[13px] ${on ? 'font-semibold text-brand' : 'text-ink'}`}>
        {label}
      </Text>
    </Pressable>
  );
}

/** Generic single-choice list in a bottom sheet. */
export function ChoiceSheet<V extends string | number>({
  visible,
  title,
  options,
  value,
  onClose,
  onPick,
}: {
  visible: boolean;
  title: string;
  options: { value: V; label: string; sub?: string }[];
  value: V | null;
  onClose: () => void;
  onPick: (v: V) => void;
}) {
  return (
    <BottomSheet visible={visible} title={title} onClose={onClose}>
      <ScrollView>
        {options.map((o) => (
          <Pressable
            key={String(o.value)}
            onPress={() => onPick(o.value)}
            accessibilityRole="button"
            accessibilityLabel={[o.label, o.sub].filter(Boolean).join(', ')}
            accessibilityState={{ selected: o.value === value }}
            className="min-h-[48px] flex-row items-center justify-between border-b border-hairline px-4 py-3 active:bg-surface-2"
          >
            <View className="flex-1 pr-3">
              <Text className="text-base text-ink">{o.label}</Text>
              {o.sub ? <Text className="text-xs text-muted">{o.sub}</Text> : null}
            </View>
            {o.value === value ? <Ionicons name="checkmark" size={20} color={colors.brand} /> : null}
          </Pressable>
        ))}
      </ScrollView>
    </BottomSheet>
  );
}
