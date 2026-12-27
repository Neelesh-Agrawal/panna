/** The longest reference Sarvam accepts with a request. */
export const MAX_SECONDS = 15;

/**
 * Trims silence at both ends (keeping a little air), caps the length at fifteen seconds and measures how much
 * of it is speech. Exported for tests.
 */
export function prepare(x: Float32Array, rate: number): { samples: Float32Array; speech: number; peak: number } {
  const win = Math.round(rate * 0.03);
  const levels: number[] = [];
  for (let i = 0; i + win <= x.length; i += win) {
    let sum = 0;
    for (let j = i; j < i + win; j++) sum += x[j] * x[j];
    levels.push(Math.sqrt(sum / win));
  }
  const loudest = Math.max(0, ...levels);
  const bar = Math.max(0.008, loudest * 0.08);
  const first = levels.findIndex((l) => l > bar), last = levels.length - 1 - [...levels].reverse().findIndex((l) => l > bar);
  if (first < 0) return { samples: new Float32Array(0), speech: 0, peak: loudest };
  const pad = Math.round(0.25 / 0.03);
  const from = Math.max(0, first - pad) * win, to = Math.min(x.length, (last + 1 + pad) * win, from + MAX_SECONDS * rate);
  const samples = x.slice(from, to);
  const speech = levels.slice(from / win, to / win).filter((l) => l > bar).length * 0.03;
  let peak = 0;
  for (const v of samples) peak = Math.max(peak, Math.abs(v));
  return { samples, speech, peak };
}

/** 16-bit PCM WAV, the format Sarvam recommends for a reference clip. Exported for tests. */
export function encodeWav(x: Float32Array, rate: number): Blob {
  const b = new DataView(new ArrayBuffer(44 + x.length * 2));
  const str = (o: number, s: string) => { for (let i = 0; i < s.length; i++) b.setUint8(o + i, s.charCodeAt(i)); };
  str(0, 'RIFF'); b.setUint32(4, 36 + x.length * 2, true); str(8, 'WAVE'); str(12, 'fmt ');
  b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true);
  b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, x.length * 2, true);
  for (let i = 0; i < x.length; i++) b.setInt16(44 + i * 2, Math.max(-1, Math.min(1, x[i])) * 0x7fff, true);
  return new Blob([b.buffer], { type: 'audio/wav' });
}
