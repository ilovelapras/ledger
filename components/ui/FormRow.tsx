import React from 'react';
import { Text, View } from 'react-native';

/** One line of a form: grey label on the left, the field right-aligned. `labelClassName` is the label's width. */
export function FormRow({ label, labelClassName = 'w-24', children }: { label: string; labelClassName?: string; children: React.ReactNode }) {
  return (
    <View className="min-h-[52px] flex-row items-center border-b border-gray-100 px-4">
      <Text className={`${labelClassName} text-sm text-gray-500`}>{label}</Text>
      <View className="flex-1 flex-row items-center justify-end">{children}</View>
    </View>
  );
}
