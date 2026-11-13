import React, { useMemo, useState } from 'react';
import { Alert, Pressable, ScrollView, Switch, Text, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { markCaptureOffered, setCaptureOn, unofferedCapture } from '../../db/capture';
import { useDb, useMutation } from '../../hooks/useLedger';
import { availableCapture } from '../../services/capture';
import { PrimaryButton } from '../../components/ui';
import { colors } from '../../components/ui/theme';

const LATER = 'You can change this anytime from the tray icon at the top of the Trans. tab.';

/**
 * "Save typing" opt-in: the import features this phone hasn't been offered yet, each off until switched on.
 * Step 2 of first setup (?next=accounts), and shown once to existing books when an update brings a new feature.
 */
export default function ImportOptIn() {
  const p = useLocalSearchParams<{ next?: string }>();
  const db = useDb();
  const mutate = useMutation();
  const features = useMemo(() => {
    const keys = unofferedCapture(db, availableCapture().map((f) => f.key));
    return availableCapture().filter((f) => keys.includes(f.key));
  }, [db]);
  const [on, setOn] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState(false);
  const next = p.next === 'accounts' ? '/accounts' : '/';

  const finish = async (accept: boolean) => {
    if (busy) return;
    setBusy(true);
    const enabled: string[] = [];
    if (accept) for (const f of features) if (on.has(f.key) && (await f.enable())) enabled.push(f.key);
    mutate((d) => {
      for (const f of features) setCaptureOn(d, f.key, enabled.includes(f.key));
      markCaptureOffered(d, features.map((f) => f.key));
    });
    setBusy(false);
    router.replace(next);
    if (!enabled.length) Alert.alert('Import is off', LATER);
  };

  if (!features.length) return <Redirect href={next} />;

  const toggle = (key: string) =>
    setOn((cur) => {
      const s = new Set(cur);
      if (!s.delete(key)) s.add(key);
      return s;
    });

  return (
    <ScrollView className="flex-1 bg-surface" contentContainerStyle={{ padding: 24, gap: 16 }}>
      {p.next === 'accounts' ? <Text className="text-xs font-semibold uppercase text-muted">Step 2 of 2 · optional</Text> : null}
      <View>
        <Text className="text-2xl font-bold text-ink">Save typing</Text>
        <Text className="mt-2 text-base leading-6 text-muted">
          Ledger can pick up transactions from your bank's alerts and put them in an inbox for you to check. Nothing is
          added to your books until you tap Add, and everything stays on this device.
        </Text>
      </View>

      {features.map((f) => (
        <Pressable key={f.key} onPress={() => toggle(f.key)} className="flex-row items-start rounded-xl border border-line p-4">
          <View className="mr-3 flex-1">
            <Text className="text-base font-semibold text-ink">{f.title}</Text>
            <Text className="mt-1 text-sm leading-5 text-muted">{f.description}</Text>
            <Text className="mt-1 text-xs text-muted">{f.needs}</Text>
          </View>
          <Switch value={on.has(f.key)} onValueChange={() => toggle(f.key)} trackColor={{ true: colors.brand }} />
        </Pressable>
      ))}

      <View className="flex-row items-start rounded-xl bg-surface-2 p-4">
        <Ionicons name="clipboard-outline" size={18} color={colors.muted} />
        <Text className="ml-2 flex-1 text-sm leading-5 text-muted">
          You can always paste a bank message into Ledger by hand; that needs no permission.
        </Text>
      </View>

      <PrimaryButton
        label={on.size ? `Turn on ${on.size === 1 ? 'this' : `these ${on.size}`}` : 'Choose any to turn on'}
        onPress={() => void finish(true)}
        disabled={busy || on.size === 0}
        color={colors.brand}
        dimmed={on.size === 0}
      />
      <Pressable onPress={() => void finish(false)} disabled={busy} className="h-11 items-center justify-center">
        <Text className="text-base font-medium" style={{ color: colors.muted }}>
          Not now
        </Text>
      </Pressable>
      <Text className="text-center text-xs text-muted">{LATER}</Text>
    </ScrollView>
  );
}
