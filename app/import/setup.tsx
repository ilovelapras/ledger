import React, { useState } from 'react';
import { Pressable, ScrollView, Switch, Text, TextInput, View } from 'react-native';
import { router } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { parseAlert } from '../../domain/importing/alerts';
import { today } from '../../domain/dates';
import { isCaptureOn, markCaptureOffered, setCaptureOn } from '../../db/capture';
import { addCandidates, countPending } from '../../db/imports';
import { useLedgerQuery, useMutation } from '../../hooks/useLedger';
import { availableCapture, type CaptureFeature } from '../../utils/capture';
import { MM } from '../../components/mm/theme';

const SHORTCUT_URL = 'ledger://import?source=shortcut&text=';

/** Import transactions (tray icon on the Trans. tab): the inbox, this phone's import switches, pasting a message, and setup guides. */
export default function ImportSetup() {
  const mutate = useMutation();
  const pending = useLedgerQuery(countPending, []);
  const features = availableCapture();
  const on = useLedgerQuery((d) => new Set(features.filter((f) => isCaptureOn(d, f.key)).map((f) => f.key)), []);

  const turn = async (f: CaptureFeature, value: boolean) => {
    const ok = value ? await f.enable() : true;
    mutate((d) => {
      setCaptureOn(d, f.key, value && ok);
      markCaptureOffered(d, [f.key]);
    });
  };
  const [text, setText] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  const read = () => {
    const c = parseAlert(text, { source: 'shortcut', today: today() });
    if (!c) {
      setMessage("No transaction found: the message needs an amount like \"SGD 12.50\".");
      return;
    }
    const added = mutate((d) => addCandidates(d, [c]));
    if (added == null) return;
    setText('');
    setMessage(added ? null : 'Already in the inbox.');
    if (added) router.push('/import');
  };

  return (
    <ScrollView style={{ backgroundColor: MM.bg }} contentContainerStyle={{ paddingBottom: 40 }} keyboardShouldPersistTaps="handled" automaticallyAdjustKeyboardInsets>
      <Pressable onPress={() => router.push('/import')} className="mt-4 flex-row items-center bg-white px-4 py-3.5 active:bg-gray-50">
        <Ionicons name="file-tray-full-outline" size={20} color="#374151" />
        <Text className="ml-3 flex-1 text-[15px] text-gray-900">Inbox</Text>
        <Text className="mr-1 text-sm text-gray-500">{pending ? `${pending} to review` : 'Empty'}</Text>
        <Ionicons name="chevron-forward" size={16} color="#9ca3af" />
      </Pressable>

      <Section title="Automatic import on this phone">
        {features.length ? (
          features.map((f) => (
            <View key={f.key} className="mb-2 rounded-xl bg-white p-4">
              <View className="flex-row items-start">
                <View className="mr-3 flex-1">
                  <Text className="text-[15px] font-semibold text-gray-900">{f.title}</Text>
                  <Text className="mt-1 text-sm text-gray-600">{f.description}</Text>
                </View>
                <Switch value={on.has(f.key)} onValueChange={(v) => void turn(f, v)} trackColor={{ true: MM.accent }} />
              </View>
              {on.has(f.key) && f.key === 'shortcuts' ? <ShortcutGuide /> : null}
            </View>
          ))
        ) : (
          <Text className="text-sm text-gray-600">
            Nothing to switch on in this version on this device. Bank app notifications, PDF statements and Gmail alerts are
            coming in a later update; until then, paste messages below.
          </Text>
        )}
      </Section>

      <Section title="Paste a bank message">
        <Text className="text-sm text-gray-600">
          Copy a transaction alert (SMS, email or app notification) from DBS, POSB, OCBC, UOB, Citi, HSBC, Standard
          Chartered or another bank and paste it here.
        </Text>
        <TextInput
          value={text}
          onChangeText={(t) => {
            setText(t);
            setMessage(null);
          }}
          multiline
          placeholder="e.g. A transaction of SGD 12.50 was made with your UOB Card ending 1234 on 01/11/26 at GRAB*FOOD."
          placeholderTextColor="#9ca3af"
          className="mt-3 min-h-[96px] rounded-lg border border-gray-200 bg-white p-3 text-[15px] text-gray-900"
          style={{ textAlignVertical: 'top' }}
        />
        {message ? <Text className="mt-2 text-xs" style={{ color: MM.accent }}>{message}</Text> : null}
        <Pressable
          onPress={read}
          disabled={!text.trim()}
          className="mt-3 items-center rounded-lg py-3"
          style={{ backgroundColor: text.trim() ? MM.accent : '#f3a5a7' }}
        >
          <Text className="font-semibold text-white">Add to inbox</Text>
        </Pressable>
      </Section>

    </ScrollView>
  );
}

function ShortcutGuide() {
  return (
    <View className="mt-3 border-t border-gray-100 pt-3">
      <Text className="text-sm text-gray-600">Set it up once per bank:</Text>
      <Steps
        steps={[
          'Open Shortcuts → Automation → + (New Automation).',
          "Choose Message (for bank SMS) and pick the sender, e.g. \"DBS\" or \"UOB\" — or choose Email and enter the bank's alert address (e.g. ibanking.alert@dbs.com).",
          'Choose "Run Immediately", then Next → New Blank Automation.',
          'Add the action "URL Encode" and set its input to Shortcut Input (for Email: its Content).',
          'Add the action "Text" and type the address below, then insert the "URL Encoded Text" variable at its end.',
          'Add the action "Open URLs" (it uses the Text) and tap Done.',
        ]}
      />
      <Text selectable className="mt-1 rounded-lg bg-gray-50 p-3 font-mono text-[13px] text-gray-900">
        {SHORTCUT_URL}
      </Text>
      <Text className="mt-2 text-xs text-gray-500">Each alert then opens Ledger and waits in the inbox until you add it.</Text>
    </View>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View className="mt-4 px-4">
      <Text className="pb-2 text-xs font-semibold uppercase text-gray-500">{title}</Text>
      {children}
    </View>
  );
}

function Steps({ steps }: { steps: string[] }) {
  return (
    <View className="mt-3">
      {steps.map((s, i) => (
        <View key={i} className="mb-2 flex-row">
          <Text className="w-6 text-sm font-semibold text-gray-700">{`${i + 1}.`}</Text>
          <Text className="flex-1 text-sm text-gray-700">{s}</Text>
        </View>
      ))}
    </View>
  );
}
