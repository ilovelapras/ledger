import type { AlertButton, AlertOptions } from 'react-native';
import { create } from 'zustand';

// Web build: React Native's Alert does nothing in a browser. webSetup.web.ts points Alert.alert here, and
// components/AlertHost.web.tsx shows the queue as in-app dialogs (the browser's own confirm() boxes look out of place
// and can only offer OK / Cancel).

export interface WebAlert {
  id: number;
  title: string;
  message?: string;
  buttons: AlertButton[];
  options?: AlertOptions;
}

interface WebAlertQueue {
  queue: WebAlert[];
  show: (title: string, message?: string, buttons?: AlertButton[], options?: AlertOptions) => void;
  close: (id: number) => void;
}

let nextId = 1;

export const useWebAlerts = create<WebAlertQueue>((set) => ({
  queue: [],
  show: (title, message, buttons, options) =>
    set((s) => ({
      queue: [...s.queue, { id: nextId++, title, message, buttons: buttons?.length ? buttons : [{ text: 'OK' }], options }],
    })),
  close: (id) => set((s) => ({ queue: s.queue.filter((a) => a.id !== id) })),
}));

/** iOS order: two short buttons side by side with Cancel on the left; otherwise stacked with Cancel last. */
export function alertLayout(buttons: AlertButton[]): { row: boolean; ordered: AlertButton[] } {
  const cancel = buttons.filter((b) => b.style === 'cancel');
  const rest = buttons.filter((b) => b.style !== 'cancel');
  const row = buttons.length === 2 && buttons.every((b) => (b.text ?? '').length <= 12);
  return { row, ordered: row ? [...cancel, ...rest] : [...rest, ...cancel] };
}
