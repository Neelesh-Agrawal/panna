import { audioContext } from './sounds';

export type Heard = { ok: true; parts: Blob[] } | { ok: false; why: 'silence' | 'blocked' | 'nomic' | 'unsupported' | 'stopped' };
export interface ListenOptions {
  /** Give up if nobody speaks for this long. Infinity keeps waiting. */
  patience: number;
  /** This much quiet after speech means they have finished. */
  silence: number;
  /** Longest recording. Anything over 25 seconds is cut into pieces, because speech to text takes under 30. */
  max: number;
  onLevel?: (level: number) => void;
  onSpeech?: () => void;
  signal?: AbortSignal;
}

const TICK = 50, PIECE = 24_000;
export const canRecord = () => typeof MediaRecorder !== 'undefined' && !!navigator.mediaDevices?.getUserMedia;
const mime = () => ['audio/webm;codecs=opus', 'audio/mp4', 'audio/ogg;codecs=opus'].find((m) => MediaRecorder.isTypeSupported(m));

/** Records until the speaker goes quiet. All the waiting happens here, so silence is never sent anywhere. */
export async function listen(o: ListenOptions): Promise<Heard> {
  if (!canRecord()) return { ok: false, why: 'unsupported' };
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
  } catch (e) {
    return { ok: false, why: (e as Error).name === 'NotFoundError' ? 'nomic' : 'blocked' };
  }
  const ctx = audioContext();
  await ctx.resume().catch(() => {});
  const src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
  an.fftSize = 1024;
  src.connect(an);
  const wave = new Float32Array(an.fftSize);

  const parts: Blob[] = [];
  let rec: MediaRecorder, chunks: Blob[];
  const startRec = () => {
    const mine: Blob[] = (chunks = []);
    rec = new MediaRecorder(stream, { mimeType: mime(), audioBitsPerSecond: 32_000 });
    rec.ondataavailable = (e) => { if (e.data.size) mine.push(e.data); };
    rec.start();
  };
  const stopRec = (keep: boolean) => new Promise<void>((done) => {
    const r = rec, c = chunks;
    if (r.state === 'inactive') return done();
    r.onstop = () => { if (keep && c.length) parts.push(new Blob(c, { type: r.mimeType })); done(); };
    r.stop();
  });

  startRec();
  const began = Date.now();
  let spoke = 0, lastVoice = 0, loud = 0, floor = 0.01, pieceAt = began;
  const why = await new Promise<'end' | 'silence' | 'stopped'>((settle) => {
    const timer = setInterval(() => {
      const now = Date.now();
      const stop = (w: 'end' | 'silence' | 'stopped') => { clearInterval(timer); settle(w); };
      if (o.signal?.aborted) return stop(spoke && o.signal.reason === 'finish' ? 'end' : 'stopped');
      an.getFloatTimeDomainData(wave);
      let sum = 0;
      for (const v of wave) sum += v * v;
      const level = Math.sqrt(sum / wave.length);
      const bar = Math.max(0.012, floor * 2.6);
      const voice = level > bar;
      if (!voice) floor = floor * 0.95 + level * 0.05;
      o.onLevel?.(Math.min(1, level * 9));
      loud = voice ? loud + 1 : 0;
      if (loud >= 3) { if (!spoke) { spoke = now; o.onSpeech?.(); } lastVoice = now; }
      if (spoke) {
        if (now - lastVoice > o.silence || now - spoke > o.max) return stop('end');
        // Cut long speech at a small pause, or anyway just before the limit.
        if (now - pieceAt > (now - lastVoice > 250 ? PIECE * 0.8 : PIECE)) { pieceAt = now; void stopRec(true); startRec(); }
      } else {
        if (now - began > o.patience) return stop('silence');
        // While waiting, start over during quiet moments so the recording holds little more than the speech.
        if (now - pieceAt > 4000 && !voice) { pieceAt = now; void stopRec(false); startRec(); }
      }
    }, TICK);
  });
  await stopRec(why === 'end');
  stream.getTracks().forEach((t) => t.stop());
  src.disconnect();
  o.onLevel?.(0);
  if (why !== 'end') return { ok: false, why };
  return parts.length ? { ok: true, parts } : { ok: false, why: 'silence' };
}
