import { useApp } from '../app/store';

/** Small paper-and-pencil sounds, made on the spot: filtered noise for paper, short soft tones for a tap on wood. */
let ctx: AudioContext | null = null;
export const audioContext = () => (ctx ??= new AudioContext());

function noise(at: number, dur: number, freq: number, gain: number, sweep = 1) {
  const c = audioContext();
  const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * Math.sin((Math.PI * i) / d.length);
  const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
  src.buffer = buf; f.type = 'bandpass'; f.Q.value = 1.2; g.gain.value = gain;
  f.frequency.setValueAtTime(freq, at); f.frequency.exponentialRampToValueAtTime(freq * sweep, at + dur);
  src.connect(f).connect(g).connect(c.destination); src.start(at);
}
function tap(at: number, freq: number, gain: number, dur = 0.12) {
  const c = audioContext(), o = c.createOscillator(), g = c.createGain();
  o.type = 'triangle'; o.frequency.value = freq;
  g.gain.setValueAtTime(0.0001, at); g.gain.exponentialRampToValueAtTime(gain, at + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, at + dur);
  o.connect(g).connect(c.destination); o.start(at); o.stop(at + dur);
}
export type Sound = 'listen' | 'saved' | 'unsure' | 'shutter' | 'turn';
/** Resolves when the sound has ended, so the microphone never records it. */
export function sound(name: Sound): Promise<void> {
  const p = useApp.getState().profile;
  if (p && !p.settings.sounds && !p.settings.prompts) return Promise.resolve();
  try {
    const c = audioContext();
    void c.resume();
    const t = c.currentTime + 0.01;
    const long = { listen: 0.24, saved: 0.32, unsure: 0.34, shutter: 0.2, turn: 0.3 }[name];
    if (name === 'listen') { tap(t, 520, 0.12); tap(t + 0.1, 780, 0.12); }
    if (name === 'saved') { noise(t, 0.2, 1800, 0.12, 0.5); tap(t + 0.18, 330, 0.14, 0.14); }
    if (name === 'unsure') { noise(t, 0.12, 900, 0.14); noise(t + 0.18, 0.14, 600, 0.14); }
    if (name === 'shutter') { noise(t, 0.05, 3000, 0.2); noise(t + 0.09, 0.08, 1500, 0.2); }
    if (name === 'turn') noise(t, 0.28, 900, 0.1, 3);
    return new Promise((r) => setTimeout(r, long * 1000));
  } catch {
    return Promise.resolve();
  }
}
