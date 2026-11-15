import React from 'react';
import { Pressable, Text, View } from 'react-native';
import { Chevron } from './Chevron';

/**
 * A rounded white box on the grey page (Summary: Accounts, Budget, Export), with a title; a › when it opens
 * something. `inset`: a quiet grey box inside a white area instead, with no title (a card's statement).
 */
export function Card({ title, onPress, inset, className = '', children }: { title?: string; onPress?: () => void; inset?: boolean; className?: string; children: React.ReactNode }) {
  const box = `${inset ? 'rounded-lg bg-surface-2 p-3' : 'mx-3 mt-3 rounded-xl bg-surface p-4'} ${className}`;
  const body = (
    <>
      {title ? (
        <View className="mb-2 flex-row items-center justify-between">
          <Text className="text-base font-semibold text-ink">{title}</Text>
          {onPress ? <Chevron /> : null}
        </View>
      ) : null}
      {children}
    </>
  );
  // A box that opens nothing is a plain View, so a screen reader reaches each row instead of one "dimmed" button.
  return onPress ? (
    <Pressable onPress={onPress} accessibilityRole="button" className={box}>
      {body}
    </Pressable>
  ) : (
    <View className={box}>{body}</View>
  );
}

/** A label and its value on one line inside a Card; `strong` for the line that matters most. */
export function CardRow({ label, strong, children }: { label: string; strong?: boolean; children: React.ReactNode }) {
  return (
    <View className="flex-row items-center justify-between py-1" accessible>
      <Text className={`text-sm ${strong ? 'font-semibold text-ink' : 'text-ink-2'}`}>{label}</Text>
      {children}
    </View>
  );
}
