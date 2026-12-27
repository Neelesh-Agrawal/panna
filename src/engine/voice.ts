import { db, type LovedVoice } from '../db/db';
import type { Lang } from '../books/lang';
import { speakerFor } from '../profiles/presets';
import { toast, useApp } from '../app/store';
import { ApiError, cloneTts, tts } from './api';

export type PlayEnd = 'done' | 'stopped' | 'blocked' | 'novoice';
const SILENCE = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAIA+AAACABAAZGF0YQAAAAA=';
const inflight = new Map<string, Promise<Blob | null>>();

function toDevice(state: 'deviceVoice') {
  if (useApp.getState().voice === 'device') return;
  useApp.setState({ voice: 'device' });
  toast(state);
}

/**
 * The recording for some words, from this device if it has been heard before. Null means "use the phone's voice".
 * `loved` is for the book: it is read in the reader's chosen loved one's voice when there is one.
 */
export function getClip(text: string, lang: Lang, loved = false): Promise<Blob | null> {
  if (loved && useApp.getState().profile?.settings.ownVoice) return lovedClip(text, lang).then((b) => b ?? narratorClip(text, lang));
  return narratorClip(text, lang);
}

let lovedCache: LovedVoice | null = null;
async function lovedVoice(): Promise<LovedVoice | null> {
  const id = useApp.getState().profile?.settings.ownVoice;
  if (!id) return null;
  if (lovedCache?.id !== id) lovedCache = (await db.voices.get(id).catch(() => undefined)) ?? null;
  return lovedCache;
}
let lovedFailed = false;
/** A sentence in the loved one's voice, or null to fall back to Panna's narrator (never straight to the phone's voice). */
async function lovedClip(text: string, lang: Lang): Promise<Blob | null> {
  const v = await lovedVoice();
  if (!v) return null;
  const key = `own:${v.id}|${text}`;
  const running = inflight.get(key);
  if (running) return running;
  const job = (async () => {
    const have = await db.clips.get(key).catch(() => undefined);
    if (have) return have.blob;
    if (!navigator.onLine) return null;
    for (let i = 0; ; i++) {
      try {
        const blob = await cloneTts(text, lang, v.wav);
        countChars(text.length);
        if (blob.type.includes('mpeg')) await keep(key, blob); // the mock hum is not worth keeping
        return blob;
      } catch (e) {
        const code = e instanceof ApiError ? e.code : 'busy';
        if (i >= 1 || ['key', 'credits', 'offline', 'bad'].includes(code)) {
          if (!lovedFailed) { lovedFailed = true; toast('ownVoiceFailed', { params: { name: v.name } }); setTimeout(() => { lovedFailed = false; }, 120_000); }
          return null;
        }
        await new Promise((r) => setTimeout(r, 700));
      }
    }
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

function narratorClip(text: string, lang: Lang): Promise<Blob | null> {
  const p = useApp.getState().profile;
  const speaker = speakerFor(lang, p?.kind ?? 'busy', p?.settings.voice ?? 'narration');
  const key = `${speaker}|${text}`;
  const running = inflight.get(key);
  if (running) return running;
  const job = (async () => {
    const have = await db.clips.get(key).catch(() => undefined);
    if (have) return have.blob;
    if (useApp.getState().voice === 'device' || !navigator.onLine) return null;
    for (let i = 0; ; i++) {
      try {
        const blob = await tts(text, lang, speaker);
        countChars(text.length);
        if (blob.type.includes('mpeg')) await keep(key, blob); // the mock hum is not worth keeping
        return blob;
      } catch (e) {
        const code = e instanceof ApiError ? e.code : 'busy';
        if (code === 'key' || code === 'credits') { toDevice('deviceVoice'); return null; }
        if (code === 'offline' || code === 'bad') return null;
        if (i >= 1) { toDevice('deviceVoice'); setTimeout(() => useApp.setState({ voice: 'sarvam' }), 60_000); return null; }
        await new Promise((r) => setTimeout(r, 700));
      }
    }
  })().finally(() => inflight.delete(key));
  inflight.set(key, job);
  return job;
}

async function keep(key: string, blob: Blob) {
  try {
    await db.clips.put({ key, blob, at: Date.now(), size: blob.size });
  } catch (e) {
    const name = (e as { name?: string; inner?: { name?: string } });
    if (name.name !== 'QuotaExceededError' && name.inner?.name !== 'QuotaExceededError') return;
    const old = await db.clips.orderBy('at').limit(200).primaryKeys();
    await db.clips.bulkDelete(old).catch(() => {});
    toast('storage');
  }
}
export const charsUsed = () => Number(localStorage.getItem('panna.chars') ?? 0);
const countChars = (n: number) => localStorage.setItem('panna.chars', String(charsUsed() + n));

/**
 * One speaking channel. The book has one and Panna's own messages have another, so a message
 * can be spoken while the book keeps its place.
 */
export class Voice {
  readonly el = new Audio();
  private finish: ((e: PlayEnd) => void) | null = null;
  private device: { text: string; lang: Lang; rate: number } | null = null;
  private quiet = false;
  private run = 0;
  /** The sound stopped and it wasn't Panna: a call, another app, or headphones pulled out. */
  onInterrupted: () => void = () => {};

  /** The book's channel reads in the loved one's voice when one is chosen; Panna's own messages never do. */
  constructor(readonly loved = false) {
    this.el.preload = 'auto';
    this.el.addEventListener('pause', () => { if (!this.quiet && this.finish && !this.el.ended) this.onInterrupted(); });
  }
  /** Must run inside a tap. After it, this element may play at any time. */
  unlock() { if (!this.finish) { this.el.src = SILENCE; void this.el.play().catch(() => {}); } }
  get busy() { return !!this.finish; }

  async play(text: string, lang: Lang, rate: number, onStart?: (seconds: number) => void): Promise<PlayEnd> {
    this.stop();
    const run = ++this.run;
    let settle!: (e: PlayEnd) => void;
    const ended = new Promise<PlayEnd>((r) => { settle = r; });
    this.finish = settle;
    const clip = await getClip(text, lang, this.loved);
    if (run !== this.run) return 'stopped';
    if (!clip) { this.device = { text, lang, rate }; this.speakDevice(onStart); return ended; }
    const url = URL.createObjectURL(clip);
    this.quiet = true;
    this.el.src = url;
    this.el.defaultPlaybackRate = this.el.playbackRate = rate;
    this.el.preservesPitch = true;
    this.el.onended = () => this.end('done');
    this.el.onerror = () => { this.device = { text, lang, rate }; this.speakDevice(onStart); };
    try {
      await this.el.play();
      if (run === this.run) { this.quiet = false; onStart?.((this.el.duration || text.length / 14) / rate); }
    } catch (e) {
      if (run === this.run && (e as Error).name === 'NotAllowedError') this.end('blocked');
    }
    const how = await ended;
    URL.revokeObjectURL(url);
    return how;
  }

  private speakDevice(onStart?: (seconds: number) => void) {
    const d = this.device, synth = window.speechSynthesis;
    if (!d) return;
    if (!synth) return this.end('novoice');
    const run = this.run;
    const speak = () => {
      if (run !== this.run) return;
      const u = new SpeechSynthesisUtterance(d.text);
      const base = d.lang.slice(0, 2) === 'od' ? 'or' : d.lang.slice(0, 2);
      const voices = synth.getVoices();
      const v = voices.find((x) => x.lang.replace('_', '-') === d.lang) ?? voices.find((x) => x.lang.toLowerCase().startsWith(base));
      if (voices.length && !v) return this.end('novoice');
      if (v) u.voice = v;
      u.lang = d.lang; u.rate = d.rate;
      let begun = false;
      u.onstart = () => { begun = true; if (run === this.run) onStart?.(d.text.length / 14 / d.rate); };
      u.onend = () => { if (run === this.run && this.device === d) this.end('done'); };
      u.onerror = (e) => { if (run === this.run && this.device === d) this.end(e.error === 'not-allowed' ? 'blocked' : e.error === 'canceled' || e.error === 'interrupted' ? 'stopped' : 'novoice'); };
      synth.cancel();
      synth.speak(u);
      setTimeout(() => { if (!begun && run === this.run && this.device === d) { synth.cancel(); this.end('novoice'); } }, 5000);
    };
    if (synth.getVoices().length) speak();
    else { let once = false; const f = () => { if (!once) { once = true; speak(); } }; synth.addEventListener('voiceschanged', f, { once: true }); setTimeout(f, 600); }
  }
  private end(how: PlayEnd) { const f = this.finish; this.finish = null; this.device = null; f?.(how); }

  setRate(rate: number) { this.el.playbackRate = rate; if (this.device) this.device.rate = rate; }
  pause() { this.quiet = true; this.el.pause(); if (this.device) { this.stop(); } }
  /** False when there is nothing to pick up again and the sentence should start over. */
  resume(): boolean {
    if (!this.finish || !this.el.src || this.el.ended) return false;
    this.quiet = false;
    void this.el.play().catch(() => this.onInterrupted());
    return true;
  }
  stop() {
    this.run++;
    this.quiet = true;
    this.el.pause();
    if (this.device) { this.device = null; window.speechSynthesis?.cancel(); }
    this.end('stopped');
  }
}

export const book = new Voice(true);
export const panna = new Voice();
