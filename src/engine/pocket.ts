import { create } from 'zustand';

/**
 * Pocket mode: the phone goes in a pocket and the earphones do everything.
 * The screen is kept awake (but dark), because a page that stays visible keeps its microphone and
 * audio working; touches on the screen are ignored so a pocket can't press anything.
 */
interface Pocket { on: boolean; awake: boolean }
export const usePocket = create<Pocket>(() => ({ on: false, awake: false }));

let lock: WakeLockSentinel | null = null;
async function keepAwake() {
  try {
    lock = (await navigator.wakeLock?.request('screen')) ?? null;
    lock?.addEventListener('release', () => { if (usePocket.getState().on) usePocket.setState({ awake: false }); });
  } catch { lock = null; }
  usePocket.setState({ awake: !!lock });
}
// The browser lets go of the lock whenever the page is hidden; take it again on return.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (usePocket.getState().on && document.visibilityState === 'visible') void keepAwake(); });

export async function pocketOn() {
  if (usePocket.getState().on) return;
  usePocket.setState({ on: true });
  await keepAwake();
}
export function pocketOff() {
  if (!usePocket.getState().on) return;
  usePocket.setState({ on: false, awake: false });
  void lock?.release().catch(() => {});
  lock = null;
}

/**
 * One press or two. Earphones have a single button, so a second press soon after the first
 * means something else. The single press waits `gap` ms to be sure it was only one.
 */
export function presses(single: () => void, double: () => void, gap = 450) {
  let timer: ReturnType<typeof setTimeout> | null = null;
  return () => {
    if (timer) { clearTimeout(timer); timer = null; double(); return; }
    timer = setTimeout(() => { timer = null; single(); }, gap);
  };
}
