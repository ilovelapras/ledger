import React, { useState } from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';
import { router } from 'expo-router';
import { CURRENCIES } from '../domain/money';
import { unofferedCapture } from '../db/capture';
import { setBaseCurrency, setSetting } from '../db/settings';
import { useDb, useMutation, useSettings } from '../hooks/useLedger';
import { availableCapture } from '../services/capture';
import { PrimaryButton } from '../components/ui';
import { colors } from '../components/ui/theme';
import { ChoiceSheet } from '../components/sheets/ChoiceSheet';

export default function Onboarding() {
  const settings = useSettings();
  const db = useDb();
  const mutate = useMutation();
  const [currency, setCurrency] = useState(settings.baseCurrency);
  const [picking, setPicking] = useState(false);

  const finish = () => {
    const ok = mutate((db) => {
      setBaseCurrency(db, currency);
      setSetting(db, 'onboarded', '1');
      return true;
    });
    if (!ok) return;
    // Step 2 (optional): the import features this phone can use.
    if (unofferedCapture(db, availableCapture().map((f) => f.key)).length) router.replace({ pathname: '/onboarding/import', params: { next: 'accounts' } });
    else router.replace('/accounts');
  };

  const name = CURRENCIES.find((c) => c.code === currency)?.name ?? currency;
  return (
    <ScrollView className="flex-1 bg-surface" contentContainerStyle={{ padding: 24, gap: 20 }}>
      <View>
        <Text className="text-3xl font-bold text-ink">Ledger</Text>
        <Text className="mt-2 text-base leading-6 text-muted">
          Track income, expenses and transfers across cash, bank accounts and cards. Everything stays on this device.
        </Text>
      </View>
      <View>
        <Text className="mb-2 text-sm font-medium text-ink-2">Main currency</Text>
        <Pressable onPress={() => setPicking(true)} className="flex-row items-center justify-between rounded-lg border border-line-strong px-4 py-3">
          <Text className="text-base text-ink">{`${currency} — ${name}`}</Text>
          <Text className="text-sm" style={{ color: colors.brandText }}>
            Change
          </Text>
        </Pressable>
        <Text className="mt-2 text-xs text-muted">
          Totals and charts use this currency. Accounts can be in other currencies too. It can't change after your first entry.
        </Text>
      </View>
      <View className="rounded-xl bg-surface-2 p-4">
        <Text className="text-sm font-semibold text-ink">Next</Text>
        <Text className="mt-1 text-sm leading-5 text-muted">
          You'll start with Cash, Bank Account, Joint Account and Debit Card. Tap and hold one to enter its current balance, or tap + to add your own.
        </Text>
      </View>
      <PrimaryButton label="Start" onPress={finish} />
      <ChoiceSheet
        visible={picking}
        title="Main currency"
        value={currency}
        options={CURRENCIES.map((c) => ({ value: c.code, label: `${c.code} — ${c.name}` }))}
        onClose={() => setPicking(false)}
        onPick={(c) => {
          setCurrency(c);
          setPicking(false);
        }}
      />
    </ScrollView>
  );
}
