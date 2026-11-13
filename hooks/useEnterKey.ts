import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';

/**
 * Web (iPad / Mac keyboards): Enter runs `action`, e.g. Save on the entry form. Ignored while typing in a multi-line
 * box, on a focused button (Enter already presses it), and while a sheet or dialog is open. Does nothing on phones.
 */
export function useEnterKey(action: () => void): void {
  const latest = useRef(action);
  useEffect(() => {
    latest.current = action;
  });
  useEffect(() => {
    if (Platform.OS !== 'web' || typeof document === 'undefined') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Enter' || e.shiftKey || e.altKey || e.ctrlKey || e.metaKey || e.isComposing || e.defaultPrevented) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'BUTTON' || target.getAttribute('role') === 'button')) return;
      // A sheet (React Native Modal) or an in-app dialog is open: Enter belongs to it.
      if (document.querySelector('[aria-modal="true"], [role="dialog"], [role="alertdialog"]')) return;
      e.preventDefault();
      latest.current();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, []);
}
