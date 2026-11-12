import React from 'react';
import type { ComponentProps } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './theme';

/**
 * What a main screen shows when it has nothing yet: an icon, what belongs here, and the button that starts it.
 * (A short list inside a screen uses `EmptyText` instead.)
 */
export function EmptyState({
  icon,
  title,
  text,
  action,
  onAction,
}: {
  icon: ComponentProps<typeof Ionicons>['name'];
  title: string;
  text?: string;
  action?: string;
  onAction?: () => void;
}) {
  return (
    <View className="items-center px-8 pb-6 pt-12">
      <Ionicons name={icon} size={40} color={colors.faint} />
      <Text className="mt-3 text-center text-base font-medium text-ink-2">{title}</Text>
      {text ? <Text className="mt-1 text-center text-sm text-muted">{text}</Text> : null}
      {action && onAction ? (
        <Pressable onPress={onAction} accessibilityRole="button" className="mt-4 min-h-[44px] justify-center rounded-full bg-brand px-5">
          <Text className="text-[15px] font-semibold text-on-brand">{action}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}
