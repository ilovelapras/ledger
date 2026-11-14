import React from 'react';
import { Pressable, ScrollView, Text, View } from 'react-native';

// Icons that suit categories and accounts, in the order of a household's spending. Any other emoji can still be
// typed in the icon box beside the grid.
const EMOJI = [
  // food and drink
  '🍚', '🍜', '🍱', '🍔', '🍕', '🍣', '🥗', '🍰', '☕', '🍺', '🍷', '🥤', '🛒', '🥬', '🍎', '🍳',
  // getting around
  '🚗', '🚕', '🚌', '🚇', '✈️', '⛽', '🚲', '🛵', '🚢', '🧳',
  // home and bills
  '🏠', '🛋️', '💡', '💧', '🔥', '📶', '📱', '💻', '🧹', '🧺', '🔧', '🪴',
  // shopping and care
  '👕', '👗', '👟', '👜', '💄', '💇', '💍', '🎁', '🛍️',
  // health
  '💊', '🏥', '🦷', '💪', '🧘', '🩺',
  // leisure
  '🎬', '🎮', '🎵', '📚', '🎨', '⚽', '🏖️', '🎉', '🎤', '🎟️',
  // family
  '👶', '🧒', '👪', '👫', '🐶', '🐱', '🎓', '🏫',
  // money
  '💵', '💰', '💳', '🏦', '📈', '📉', '🧾', '💼', '🪙', '🏧', '💸', '🤝', '🏛️', '🛡️',
  // giving and the rest
  '🙏', '⛪', '🕌', '🛕', '❤️', '🎗️', '📦', '✉️', '🌏', '⭐', '❓',
];

/**
 * A grid of emoji to tap instead of finding one on the keyboard. `height` makes it scroll inside a dialog;
 * leave it out inside a sheet that already scrolls.
 */
export function EmojiGrid({ value, onPick, height }: { value: string; onPick: (emoji: string) => void; height?: number }) {
  const grid = (
    <View className="flex-row flex-wrap">
      {EMOJI.map((e) => {
        const on = e === value;
        return (
          <Pressable
            key={e}
            onPress={() => onPick(e)}
            accessibilityRole="button"
            accessibilityLabel={`Icon ${e}`}
            accessibilityState={{ selected: on }}
            className={`min-h-[44px] w-[12.5%] items-center justify-center rounded-lg active:bg-surface-3 ${on ? 'bg-brand-soft' : ''}`}
          >
            <Text className="text-xl">{e}</Text>
          </Pressable>
        );
      })}
    </View>
  );
  if (height == null) return grid;
  return (
    <ScrollView style={{ height }} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
      {grid}
    </ScrollView>
  );
}
