import React from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLUMN_WIDTH } from '../Providers';
import { colors } from '../ui/theme';

/** A sheet that slides up from the bottom: title, ×, optional buttons beside the ×, then its content. */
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
        <Pressable className="flex-1 bg-scrim/30" onPress={onClose} accessibilityLabel="Close" />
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
