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

/**
 * Android Chrome hands the earphone button only to a page that is playing something longer than about
 * five seconds. Book sentences are shorter than that, so in pocket mode a quiet loop plays underneath:
 * ten seconds of silence, over and over, which keeps the button coming to Panna.
 */
let carrier: HTMLAudioElement | null = null;
function silence(seconds: number): string {
  const rate = 8000, n = rate * seconds, b = new DataView(new ArrayBuffer(44 + n));
  const text = (at: number, s: string) => [...s].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
  text(0, 'RIFF'); b.setUint32(4, 36 + n, true); text(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true);
  b.setUint32(24, rate, true); b.setUint32(28, rate, true); b.setUint16(32, 1, true); b.setUint16(34, 8, true); text(36, 'data'); b.setUint32(40, n, true);
  for (let i = 0; i < n; i++) b.setUint8(44 + i, 128);
  return URL.createObjectURL(new Blob([b.buffer], { type: 'audio/wav' }));
}
function carry(on: boolean) {
  if (typeof Audio === 'undefined') return;
  if (!carrier && on) {
    carrier = new Audio(silence(10));
    carrier.loop = true;
    // If the phone pauses it (a press it handled itself), start it again while pocket mode is on.
    carrier.addEventListener('pause', () => { if (usePocket.getState().on) setTimeout(() => void carrier?.play().catch(() => {}), 300); });
  }
  if (!carrier) return;
  if (on) void carrier.play().catch(() => {}); else carrier.pause();
}

export async function pocketOn() {
  if (usePocket.getState().on) return;
  usePocket.setState({ on: true });
  carry(true);
  await keepAwake();
}
export function pocketOff() {
  if (!usePocket.getState().on) return;
  usePocket.setState({ on: false, awake: false });
  carry(false);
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
