import React from 'react';
import { Modal, Pressable, Text, View } from 'react-native';
import type { AlertButton } from 'react-native';
import { alertLayout, useWebAlerts } from '../utils/webAlerts';

const BLUE = '#007aff';
const RED = '#ff3b30';

/** Web build: shows Alert.alert calls as dialogs styled like the iPhone's (see utils/webAlerts.ts). */
export function AlertHost() {
  const alert = useWebAlerts((s) => s.queue[0]);
  const close = useWebAlerts((s) => s.close);
  if (!alert) return null;

  const { row, ordered } = alertLayout(alert.buttons);
  const press = (b?: AlertButton) => {
    // Close first: the button may open the next dialog.
    close(alert.id);
    b?.onPress?.();
  };
  const cancel = alert.buttons.find((b) => b.style === 'cancel');
  // Escape / tapping outside: only when the dialog can be dismissed (it has a Cancel, or says so).
  const dismiss = () => {
    if (cancel) press(cancel);
    else if (alert.options?.cancelable) {
      close(alert.id);
      alert.options.onDismiss?.();
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={dismiss}>
      <Pressable onPress={dismiss} className="flex-1 items-center justify-center px-10" style={{ backgroundColor: 'rgba(0,0,0,0.35)' }}>
        <Pressable
          accessibilityRole="alert"
          className="w-full overflow-hidden rounded-2xl"
          style={{ maxWidth: 300, backgroundColor: 'rgba(250,250,250,0.98)' }}
          onPress={() => undefined}
        >
          <View className="px-4 pb-4 pt-5">
            <Text className="text-center text-[17px] font-semibold text-gray-900">{alert.title}</Text>
            {alert.message ? <Text className="mt-1 text-center text-[13px] leading-[18px] text-gray-800">{alert.message}</Text> : null}
          </View>
          <View style={{ flexDirection: row ? 'row' : 'column' }}>
            {ordered.map((b, i) => (
              <Pressable
                key={`${i}-${b.text}`}
                onPress={() => press(b)}
                className="items-center justify-center px-3 py-3 active:bg-gray-200"
                style={{
                  flex: row ? 1 : undefined,
                  borderTopWidth: 0.5,
                  borderLeftWidth: row && i > 0 ? 0.5 : 0,
                  borderColor: 'rgba(60,60,67,0.29)',
                }}
              >
                <Text
                  className="text-center text-[17px]"
                  style={{ color: b.style === 'destructive' ? RED : BLUE, fontWeight: b.style === 'cancel' ? '600' : '400' }}
                >
                  {b.text ?? 'OK'}
                </Text>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
