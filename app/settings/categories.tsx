import React, { useState } from 'react';
import { Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import type { Account } from '../../domain/types';
import { createCategory, listCategories, moveCategory, removeCategory, restoreCategory, updateCategory } from '../../db/categories';
import { useLedgerQuery, useMutation } from '../../hooks/useLedger';
import { EmojiGrid, HeaderAction, Toggle } from '../../components/ui';
import { colors } from '../../components/ui/theme';

interface Editing {
  id: number | null;
  parentId: number | null;
  name: string;
  icon: string;
}

export default function CategorySettings() {
  const { type: typeParam } = useLocalSearchParams<{ type?: string }>();
  const type = typeParam === 'income' ? 'income' : 'expense';
  const mutate = useMutation();
  const [showHidden, setShowHidden] = useState(false);
  const [editing, setEditing] = useState<Editing | null>(null);
  const groups = useLedgerQuery((db) => listCategories(db, type, showHidden), [type, showHidden]);

  const save = () => {
    if (!editing) return;
    const ok = mutate((db) => {
      const icon = editing.icon.trim() || null;
      if (editing.id) updateCategory(db, editing.id, { name: editing.name, icon });
      else createCategory(db, { type, name: editing.name, icon, parentId: editing.parentId });
      return true;
    });
    if (ok) setEditing(null);
  };

  const remove = (a: Account) =>
    Alert.alert(`Remove "${a.name}"?`, 'Categories with transactions are hidden (history kept); unused ones are deleted.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          const r = mutate((db) => removeCategory(db, a.id));
          if (r === 'hidden') Alert.alert('Hidden', `"${a.name}" has transactions, so it was hidden. Turn on "Show hidden" to restore it.`);
        },
      },
    ]);

  const row = (a: Account, sub: boolean) => (
    <View key={a.id} className="flex-row items-center border-b border-hairline bg-surface py-3 pr-2" style={{ paddingLeft: sub ? 44 : 16 }}>
      <Pressable onPress={() => setEditing({ id: a.id, parentId: a.parent_id, name: a.name, icon: a.icon ?? '' })} className="flex-1 flex-row items-center">
        <Text className="mr-2 text-lg">{a.icon ?? '•'}</Text>
        <Text className={`text-[15px] ${a.is_active ? 'text-ink' : 'text-muted line-through'}`}>{a.name}</Text>
      </Pressable>
      {a.is_active ? (
        <>
          <IconBtn name="chevron-up" onPress={() => mutate((db) => moveCategory(db, a.id, -1))} label="Move up" />
          <IconBtn name="chevron-down" onPress={() => mutate((db) => moveCategory(db, a.id, 1))} label="Move down" />
          <IconBtn name="remove-circle-outline" color={colors.danger} onPress={() => remove(a)} label="Remove" />
        </>
      ) : (
        <Pressable onPress={() => mutate((db) => restoreCategory(db, a.id))} className="px-2">
          <Text className="text-sm" style={{ color: colors.brandText }}>
            Restore
          </Text>
        </Pressable>
      )}
    </View>
  );

  return (
    <View className="flex-1" style={{ backgroundColor: colors.canvas }}>
      <Stack.Screen
        options={{
          title: type === 'income' ? 'Income categories' : 'Expense categories',
          headerRight: () => (
            <HeaderAction onPress={() => setEditing({ id: null, parentId: null, name: '', icon: '' })} label="Add category" icon="add" size={26} />
          ),
        }}
      />
      <View className="flex-row items-center justify-between bg-surface px-4 py-2">
        <Text className="text-sm text-muted">Show hidden</Text>
        <Toggle value={showHidden} onValueChange={setShowHidden} label="Show hidden" />
      </View>
      <ScrollView contentContainerStyle={{ paddingBottom: 32 }}>
        {groups.map((g) => (
          <View key={g.category.id} className="mt-1">
            {row(g.category, false)}
            {g.subcategories.map((s) => row(s, true))}
            {g.category.is_active ? (
              <Pressable
                onPress={() => setEditing({ id: null, parentId: g.category.id, name: '', icon: '' })}
                className="border-b border-hairline bg-surface py-2.5"
                style={{ paddingLeft: 44 }}
              >
                <Text className="text-sm" style={{ color: colors.brandText }}>{`+ Subcategory of ${g.category.name}`}</Text>
              </Pressable>
            ) : null}
          </View>
        ))}
      </ScrollView>

      <Modal visible={!!editing} transparent animationType="fade" onRequestClose={() => setEditing(null)}>
        {/* Android is edge-to-edge, so the window doesn't shrink for the keyboard: padding on both platforms (Expo's
            keyboard guide), and the card scrolls when the space left is shorter than it, so Save stays reachable. */}
        <View className="flex-1 bg-scrim/40">
          <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
            <ScrollView
              contentContainerStyle={{ flexGrow: 1, justifyContent: 'center', paddingHorizontal: 32, paddingVertical: 24 }}
              keyboardShouldPersistTaps="handled"
            >
              <View className="w-full rounded-2xl bg-surface p-5">
                <Text className="text-lg font-semibold text-ink">
                  {editing?.id ? 'Edit category' : editing?.parentId ? 'New subcategory' : 'New category'}
                </Text>
                <View className="mt-3 flex-row gap-2">
                  <TextInput
                    value={editing?.icon ?? ''}
                    onChangeText={(icon) => editing && setEditing({ ...editing, icon })}
                    placeholder="🙂"
                    maxLength={8}
                    className="w-14 rounded-lg border border-line-strong text-center text-xl"
                  />
                  <TextInput
                    value={editing?.name ?? ''}
                    onChangeText={(name) => editing && setEditing({ ...editing, name })}
                    placeholder="Name"
                    placeholderTextColor={colors.faint}
                    autoFocus
                    className="flex-1 rounded-lg border border-line-strong px-3 py-2.5 text-base text-ink"
                    onSubmitEditing={save}
                  />
                </View>
                {/* Tap an icon, or type any emoji in the box beside the name. */}
                <View className="mt-3">
                  <EmojiGrid value={editing?.icon ?? ''} onPick={(icon) => editing && setEditing({ ...editing, icon })} height={176} />
                </View>
                <View className="mt-4 flex-row justify-end gap-6">
                  <Pressable onPress={() => setEditing(null)} hitSlop={8}>
                    <Text className="text-base text-muted">Cancel</Text>
                  </Pressable>
                  <Pressable onPress={save} hitSlop={8}>
                    <Text className="text-base font-semibold" style={{ color: colors.brandText }}>
                      Save
                    </Text>
                  </Pressable>
                </View>
              </View>
            </ScrollView>
          </KeyboardAvoidingView>
        </View>
      </Modal>
    </View>
  );
}

function IconBtn({ name, onPress, color = colors.muted, label }: { name: 'chevron-up' | 'chevron-down' | 'remove-circle-outline'; onPress: () => void; color?: string; label: string }) {
  return (
    <Pressable onPress={onPress} hitSlop={6} className="px-2" accessibilityLabel={label}>
      <Ionicons name={name} size={20} color={color} />
    </Pressable>
  );
}
