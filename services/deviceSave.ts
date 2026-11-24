import { create } from 'zustand';

/**
 * Web only (services/ledgerDb.web.ts): whether the last change is stored on this device yet. The web app keeps the
 * database in memory and stores it in the background after each change; this goes `failing` when storing it fails,
 * and back when a retry works (components/DeviceSaveBanner.tsx shows it). On the phones it always stays clear.
 */
export const useDeviceSave = create<{ failing: boolean; error?: string }>(() => ({ failing: false }));
