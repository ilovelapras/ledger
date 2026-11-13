import { Platform } from 'react-native';

// Ways transactions can reach the import inbox without typing, that the user turns on per phone. Later features
// (bank app notifications, PDF statements, Gmail) are added here; the setup prompt and More pick them up from this list.
// Pasting a bank message needs no permission, so it is always on and not listed.

export interface CaptureFeature {
  key: string;
  title: string;
  /** What it reads. */
  description: string;
  /** What turning it on involves. */
  needs: string;
  /** Whether this phone / build can use it. */
  available: () => boolean;
  /** Ask for any permission it needs; resolves to whether it is now on. */
  enable: () => Promise<boolean>;
}

export const CAPTURE_FEATURES: CaptureFeature[] = [
  {
    key: 'shortcuts',
    title: 'Bank SMS & alert emails',
    description: 'An iPhone Shortcuts automation passes each bank SMS or alert email to Ledger as it arrives.',
    needs: 'A one-time automation in the Shortcuts app (steps shown under the tray icon on the Trans. tab).',
    available: () => Platform.OS === 'ios',
    enable: async () => true,
  },
];

export function availableCapture(): CaptureFeature[] {
  return CAPTURE_FEATURES.filter((f) => f.available());
}
