import React, { useMemo, useState } from 'react';
import { Alert, ScrollView, Text, TextInput, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { bankBrand, SG_BANKS } from '../../domain/banks';
import { createBank, getBank, removeBank, UNKNOWN_BANK_NAME, updateBank } from '../../db/banks';
import { useDb, useMutation } from '../../hooks/useLedger';
import { DangerButton, FooterBar, PrimaryButton, SectionLabel } from '../../components/ui';
import { colors } from '../../components/ui/theme';
import { BankLogo } from '../../components/accounts/AccountIcon';
import { LogoTile } from '../../components/sheets/BankSheets';

/** Add or edit a bank: pick it from the Singapore banks (its logo) or type another name. Params: id (edit). */
export default function EditBank() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const db = useDb();
  const mutate = useMutation();
  const existing = useMemo(() => (id ? getBank(db, Number(id)) : null), [db, id]);
  const [logo, setLogo] = useState<string | null>(existing?.logo ?? null);
  const [name, setName] = useState(existing?.name ?? '');

  const choose = (key: string | null) => {
    // Follow the logo with the name unless the user typed their own ("My Bank" is only a placeholder).
    const typedOwn = name.trim() && name.trim() !== bankBrand(logo)?.name && name.trim() !== UNKNOWN_BANK_NAME;
    setLogo(key);
    if (!typedOwn) setName(key ? bankBrand(key)!.name : '');
  };

  const save = () => {
    if (!name.trim()) return Alert.alert('Bank', 'Choose a bank or type its name.');
    const saved = mutate((d) => {
      if (existing) {
        updateBank(d, existing.id, { name, logo });
        return existing.id;
      }
      return createBank(d, { name, logo });
    });
    if (saved == null) return;
    // A new bank is empty: go straight on to its first account.
    if (existing) router.back();
    else router.replace({ pathname: '/account/edit', params: { bankId: String(saved) } });
  };

  const remove = () =>
    Alert.alert('Delete bank?', undefined, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => {
          if (mutate((d) => (removeBank(d, existing!.id), true), 'Could not delete')) router.back();
        },
      },
    ]);

  return (
    <View className="flex-1 bg-surface">
      <Stack.Screen options={{ title: existing ? 'Edit bank' : 'Add bank' }} />
      <ScrollView keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets contentContainerStyle={{ paddingBottom: 32 }}>
        <View className="min-h-[52px] flex-row items-center border-b border-hairline px-4">
          <BankLogo logo={logo} size={28} />
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="Bank name"
            placeholderTextColor={colors.faint}
            className="ml-3 flex-1 text-base text-ink"
            maxLength={60}
            accessibilityLabel="Bank name"
          />
        </View>
        <SectionLabel>Bank</SectionLabel>
        <View className="flex-row flex-wrap">
          {[...SG_BANKS.map((b) => ({ key: b.key as string | null, label: b.name })), { key: null, label: 'Other' }].map((b) => {
            const on = b.key === logo;
            return (
              <LogoTile key={b.key ?? 'other'} logo={b.key} label={b.label} on={on} onPress={() => choose(b.key)} />
            );
          })}
        </View>
        <Text className="px-4 pt-3 text-xs text-muted">
          {existing ? 'Its accounts are listed under it on the Accounts tab.' : 'Next, add your accounts at this bank. Each account can hold several currencies.'}
        </Text>
        {existing ? (
          <DangerButton label="Delete bank" icon="trash-outline" onPress={remove} className="mx-4 mt-6" />
        ) : null}
      </ScrollView>
      <FooterBar>
        <PrimaryButton label={existing ? 'Save' : 'Next'} onPress={save} />
      </FooterBar>
    </View>
  );
}
