// Subtle haptic feedback for supported mobile devices.
// Safe no-op on desktop browsers and when prefers-reduced-motion is enabled.

function canVibrate(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  if (typeof navigator.vibrate !== 'function') return false;
  if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return false;
  return true;
}

export const haptics = {
  tap() {
    if (!canVibrate()) return;
    try {
      navigator.vibrate(10);
    } catch {
      // ignore unsupported permission errors
    }
  },
  success() {
    if (!canVibrate()) return;
    try {
      navigator.vibrate([12, 40, 18]);
    } catch {
      // ignore
    }
  },
  warning() {
    if (!canVibrate()) return;
    try {
      navigator.vibrate([18, 30, 18]);
    } catch {
      // ignore
    }
  },
  error() {
    if (!canVibrate()) return;
    try {
      navigator.vibrate([28, 35, 28, 35, 20]);
    } catch {
      // ignore
    }
  },
};
