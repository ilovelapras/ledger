import React from 'react';
import { Text } from 'react-native';

/** The grey centred sentence shown where a list has nothing in it. `className` is only its padding. */
export function EmptyText({ children, className = 'py-10' }: { children: React.ReactNode; className?: string }) {
  return <Text className={`${className} text-center text-sm text-gray-500`}>{children}</Text>;
}
