import { audioContext } from './sounds';
import { canRecord } from './listen';
import { encodeWav, MAX_SECONDS, prepare } from './wav';

/** The longest reference Sarvam accepts with a request, and the least speech worth sending. */
export { MAX_SECONDS };
const MIN_SPEECH = 8;
const RATE = 16_000;

export type Recorded =
  | { ok: true; wav: Blob; seconds: number; speech: number }
  | { ok: false; why: 'short' | 'quiet' | 'blocked' | 'nomic' | 'unsupported' | 'stopped' };

/**
 * Records one voice sample for cloning: up to fifteen seconds, stopped by `signal` or by the clock.
 * Echo cancellation is left on, but no gain tricks, so the voice sounds like the person.
 */
export async function recordVoice(o: { signal: AbortSignal; onLevel?: (l: number) => void; onSecond?: (n: number) => void }): Promise<Recorded> {
  if (!canRecord()) return { ok: false, why: 'unsupported' };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false, channelCount: 1 } });
  } catch (e) {
    return { ok: false, why: (e as Error).name === 'NotFoundError' ? 'nomic' : 'blocked' };
  }
  const ctx = audioContext();
  await ctx.resume().catch(() => {});
  const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
  an.fftSize = 1024;
  src.connect(an);
  const wave = new Float32Array(an.fftSize);
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((m) => MediaRecorder.isTypeSupported(m));
  const rec = new MediaRecorder(stream, { mimeType: type, audioBitsPerSecond: 128_000 });
  const chunks: Blob[] = [];
  rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
  rec.start(250);
  const began = Date.now();
  await new Promise<void>((done) => {
    const timer = setInterval(() => {
      an.getFloatTimeDomainData(wave);
      let sum = 0;
      for (const v of wave) sum += v * v;
      o.onLevel?.(Math.min(1, Math.sqrt(sum / wave.length) * 9));
      const s = (Date.now() - began) / 1000;
      o.onSecond?.(Math.min(MAX_SECONDS, Math.floor(s)));
      if (o.signal.aborted || s >= MAX_SECONDS + 0.4) { clearInterval(timer); done(); }
    }, 50);
  });
  const stopped = new Promise<void>((r) => { rec.onstop = () => r(); });
  rec.stop();
  await stopped;
  stream.getTracks().forEach((t) => t.stop());
  src.disconnect();
  o.onLevel?.(0);
  if (o.signal.aborted && o.signal.reason === 'cancel') return { ok: false, why: 'stopped' };
  let samples: Float32Array;
  try {
    const decoded = await ctx.decodeAudioData(await new Blob(chunks, { type: rec.mimeType }).arrayBuffer());
    samples = await toMono16k(decoded);
  } catch {
    return { ok: false, why: 'short' };
  }
  const cut = prepare(samples, RATE);
  if (cut.peak < 0.02) return { ok: false, why: 'quiet' };
  if (cut.speech < MIN_SPEECH) return { ok: false, why: 'short' };
  return { ok: true, wav: encodeWav(cut.samples, RATE), seconds: cut.samples.length / RATE, speech: cut.speech };
}

async function toMono16k(b: AudioBuffer): Promise<Float32Array> {
  const off = new OfflineAudioContext(1, Math.ceil(b.duration * RATE), RATE);
  const s = off.createBufferSource();
  s.buffer = b;
  s.connect(off.destination);
  s.start();
  return (await off.startRendering()).getChannelData(0);
}

