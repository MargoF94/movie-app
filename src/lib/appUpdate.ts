// Keeping the app itself up to date. A new version downloads in the background and is used
// after a reload. Home Screen apps on iPhone come back from the background rather than
// starting again, so the app also looks for a new version every few minutes and whenever it's
// shown, and reloads itself at a quiet moment (never while you type).
import { registerSW } from 'virtual:pwa-register';

/** When this version was built (and from which commit). */
export const APP_VERSION = __APP_VERSION__;

const CHECK_EVERY = 5 * 60_000;
let registration: ServiceWorkerRegistration | undefined;
let lastCheck = 0;

/** Not in the middle of something a reload would interrupt. */
const quiet = () =>
  !(document.activeElement as HTMLElement | null)?.matches?.('input, textarea, select, [contenteditable="true"]') &&
  !document.querySelector('dialog[open]');

export function startUpdates(): void {
  registerSW({
    immediate: true,
    onNeedReload() {
      if (document.visibilityState === 'hidden' || quiet()) {
        location.reload();
        return;
      }
      // Later: once you leave the app (after its own saving on leaving), or once nothing is being typed.
      const later = () => {
        if (document.visibilityState === 'hidden') {
          cleanup();
          setTimeout(() => location.reload(), 1500);
        } else if (quiet()) {
          cleanup();
          location.reload();
        }
      };
      const timer = setInterval(later, 10_000);
      const cleanup = () => {
        clearInterval(timer);
        document.removeEventListener('visibilitychange', later);
      };
      document.addEventListener('visibilitychange', later);
    },
    onRegisteredSW(_url, reg) {
      registration = reg;
      lastCheck = Date.now();
      setInterval(() => void checkForUpdate(), CHECK_EVERY);
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') void checkForUpdate();
      });
    },
  });
}

/**
 * Looks for a newer version (at most every few minutes, unless `now`).
 * True when one was found: it downloads, then the app reloads into it.
 */
export async function checkForUpdate(now = false): Promise<boolean> {
  const reg = registration ?? (await navigator.serviceWorker?.getRegistration());
  if (!reg || (!now && Date.now() - lastCheck < CHECK_EVERY - 1000)) return false;
  lastCheck = Date.now();
  try {
    await reg.update();
  } catch {
    return false;
  }
  return !!(reg.installing || reg.waiting);
}
