import React from 'react';
import { Text } from 'react-native';

/**
 * Small grey capitals above a group of rows. `className` is only the spacing around it
 * (default: above a full-width list); pass "" when a parent already spaces it.
 */
export function SectionLabel({ children, className = 'px-4 pb-1 pt-4' }: { children: React.ReactNode; className?: string }) {
  return <Text className={`${className} text-xs font-semibold uppercase text-gray-500`}>{children}</Text>;
}
