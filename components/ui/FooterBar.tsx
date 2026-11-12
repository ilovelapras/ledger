import React from 'react';
import { View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

/**
 * The bar pinned under a form that holds its Save button. It clears the Android navigation bar (3-button or
 * gesture) and the iPhone home indicator; 20 pt when the phone has neither. `className` adds layout only.
 */
export function FooterBar({ children, className = '' }: { children: React.ReactNode; className?: string }) {
  const { bottom } = useSafeAreaInsets();
  return (
    <View className={`border-t border-gray-200 px-4 pt-3 ${className}`} style={{ paddingBottom: Math.max(bottom, 12) + 8 }}>
      {children}
    </View>
  );
}
