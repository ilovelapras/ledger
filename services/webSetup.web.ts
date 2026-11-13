// Web build start-up:
// - React Native's Alert does nothing in a browser, which would silently break every confirm dialog
//   (delete, restore, erase…). Show them as in-app dialogs instead (services/webAlerts.ts, components/AlertHost.web.tsx).
// - Ask the browser to keep this site's storage (the database, receipt photos) instead of clearing it under pressure.

import { Alert } from 'react-native';
import { useWebAlerts } from './webAlerts';

export function setupWeb(): void {
  Alert.alert = (title, message, buttons, options) => useWebAlerts.getState().show(title ?? '', message ?? undefined, buttons, options);
  void navigator.storage?.persist?.();
}
