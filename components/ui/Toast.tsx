import React, { useEffect } from 'react';
import { Pressable, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { create } from 'zustand';

interface ToastMessage {
  id: number;
  text: string;
  /** Label of the button at its right, usually "Undo". */
  action?: string;
  onAction?: () => void;
}

const useToast = create<{ current: ToastMessage | null }>(() => ({ current: null }));
let nextId = 1;

const SHOW_MS = 2500;
/** Longer when there is something to tap. */
const ACTION_MS = 6000;

/**
 * Say what just happened in a bar at the bottom of the screen ("Saved", "Deleted"), optionally with one action
 * (Undo). It replaces any bar already showing and goes away by itself. Callable from anywhere, also from a
 * screen that is closing: the bar belongs to the app, not the screen.
 */
export function showToast(text: string, action?: { label: string; onPress: () => void }): void {
  useToast.setState({ current: { id: nextId++, text, action: action?.label, onAction: action?.onPress } });
}

/** Renders the bar. Mounted once, in the root layout. */
export function ToastHost() {
  const toast = useToast((s) => s.current);
  const { bottom } = useSafeAreaInsets();

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(
      () => useToast.setState((s) => (s.current?.id === toast.id ? { current: null } : s)),
      toast.action ? ACTION_MS : SHOW_MS
    );
    return () => clearTimeout(timer);
  }, [toast]);

  if (!toast) return null;
  return (
    // Above the tab bar and a form's footer; the right edge stays clear of the round + button.
    <View pointerEvents="box-none" className="absolute left-0 right-0 items-start px-4" style={{ bottom: bottom + 76 }}>
      <View
        accessibilityRole="alert"
        accessibilityLiveRegion="polite"
        className="max-w-[440px] flex-row items-center rounded-xl bg-ink py-1 pl-4 pr-1 shadow-lg"
        style={{ marginRight: 72, elevation: 6 }}
      >
        <Text className="flex-shrink py-2.5 pr-3 text-sm text-on-brand">{toast.text}</Text>
        {toast.action ? (
          <Pressable
            onPress={() => {
              useToast.setState({ current: null });
              toast.onAction?.();
            }}
            accessibilityRole="button"
            className="min-h-[44px] justify-center rounded-lg px-3 active:bg-ink-2"
          >
            <Text className="text-sm font-bold text-on-brand">{toast.action}</Text>
          </Pressable>
        ) : (
          <View className="w-3" />
        )}
      </View>
    </View>
  );
}
