// Web build start-up:
// - React Native's Alert does nothing in a browser, which would silently break every confirm dialog
//   (delete, restore, erase…). Map it onto the browser's alert/confirm.
// - Ask the browser to keep this site's storage (the database) instead of clearing it under pressure.

import { Alert, type AlertButton } from 'react-native';

export function setupWeb(): void {
  Alert.alert = (title: string, message?: string, buttons?: AlertButton[]) => {
    const text = message ? `${title}\n\n${message}` : title;
    const choices = (buttons ?? []).filter((b) => b.style !== 'cancel');
    const cancel = (buttons ?? []).find((b) => b.style === 'cancel');
    if (!buttons || buttons.length <= 1) {
      window.alert(text);
      buttons?.[0]?.onPress?.();
      return;
    }
    // One confirm per choice, in order: OK picks it, Cancel moves on to the next one.
    for (const b of choices) {
      if (window.confirm(choices.length > 1 ? `${text}\n\nOK = ${b.text}` : text)) {
        b.onPress?.();
        return;
      }
    }
    cancel?.onPress?.();
  };
  void navigator.storage?.persist?.();
}
