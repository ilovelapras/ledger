import React from 'react';
import type { StyleProp, TextStyle } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { colors } from './theme';

/** The grey "›" at the right of a row that opens something. */
export function Chevron({ style }: { style?: StyleProp<TextStyle> }) {
  return <Ionicons name="chevron-forward" size={16} color={colors.faint} style={style} />;
}
