/** A very quiet hum, as long as the sentence would take to say. Used only when MOCK_SARVAM=1. */
export function hum(said: string): Uint8Array<ArrayBuffer> {
  const rate = 8000;
  const seconds = Math.min(12, Math.max(0.6, said.length / 16));
  const n = Math.floor(rate * seconds);
  const out = new Uint8Array(44 + n * 2);
  const v = new DataView(out.buffer);
  const put = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  put(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); put(8, 'WAVEfmt ');
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  put(36, 'data'); v.setUint32(40, n * 2, true);
  for (let i = 0; i < n; i++) {
    const swell = Math.min(1, i / 800, (n - i) / 800) * (0.7 + 0.3 * Math.sin(i / 1300));
    v.setInt16(44 + i * 2, Math.sin((i / rate) * 2 * Math.PI * 180) * 900 * swell, true);
  }
  return out;
}
