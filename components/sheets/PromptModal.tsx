import React, { useState } from 'react';
import { KeyboardAvoidingView, Modal, Pressable, Text, TextInput, View } from 'react-native';
import { colors } from '../ui/theme';

/** Cross-platform text prompt (Alert.prompt is iOS-only). */
export function PromptModal({
  visible,
  title,
  message,
  initial = '',
  placeholder,
  confirmLabel = 'OK',
  destructive,
  keyboardType = 'default',
  onCancel,
  onSubmit,
}: {
  visible: boolean;
  title: string;
  message?: string;
  initial?: string;
  placeholder?: string;
  confirmLabel?: string;
  destructive?: boolean;
  keyboardType?: 'default' | 'decimal-pad';
  onCancel: () => void;
  onSubmit: (text: string) => void;
}) {
  const [text, setText] = useState(initial);
  // Start from `initial` each time the prompt opens (state adjusted during render, not in an effect).
  const openedWith = visible ? initial : null;
  const [shownFor, setShownFor] = useState<string | null>(null);
  if (openedWith !== shownFor) {
    setShownFor(openedWith);
    if (openedWith !== null) setText(openedWith);
  }
  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      {/* Padding on both platforms: Android is edge-to-edge and doesn't resize for the keyboard (as R10's category dialog). */}
      <KeyboardAvoidingView style={{ flex: 1 }} behavior="padding">
        <View className="flex-1 items-center justify-center bg-scrim/40 px-8">
          <View className="w-full rounded-2xl bg-surface p-5">
            <Text className="text-lg font-semibold text-ink">{title}</Text>
            {message ? <Text className="mt-1 text-sm text-muted">{message}</Text> : null}
            <TextInput
              value={text}
              onChangeText={setText}
              placeholder={placeholder}
              placeholderTextColor={colors.faint}
              autoFocus
              keyboardType={keyboardType}
              className="mt-3 rounded-lg border border-line-strong px-3 py-2.5 text-base text-ink"
              onSubmitEditing={() => onSubmit(text)}
              returnKeyType="done"
            />
            <View className="mt-4 flex-row justify-end gap-6">
              <Pressable onPress={onCancel} hitSlop={8}>
                <Text className="text-base text-muted">Cancel</Text>
              </Pressable>
              <Pressable onPress={() => onSubmit(text)} hitSlop={8}>
                <Text className="text-base font-semibold" style={{ color: destructive ? colors.danger : colors.brandText }}>
                  {confirmLabel}
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
