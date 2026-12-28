import type { Lang } from '../books/lang';

export class ApiError extends Error {
  constructor(public code: 'key' | 'credits' | 'busy' | 'bad' | 'limit' | 'answer' | 'offline') { super(code); }
}

async function call(path: string, init: RequestInit, ms: number): Promise<Response> {
  if (!navigator.onLine) throw new ApiError('offline');
  let r: Response;
  try {
    r = await fetch(`/api/${path}`, { ...init, signal: AbortSignal.timeout(ms) });
  } catch {
    throw new ApiError(navigator.onLine ? 'busy' : 'offline');
  }
  if (r.ok) return r;
  const code = await r.json().then((j) => j.error, () => null);
  throw new ApiError(['key', 'credits', 'busy', 'bad', 'limit', 'answer'].includes(code) ? code : 'busy');
}
const post = (path: string, body: unknown, ms = 45_000) => call(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }, ms);

export const tts = (text: string, lang: Lang, speaker: string) => post('tts', { text, lang, speaker }, 25_000).then((r) => r.blob());
/** A sentence in a loved one's voice: the recording goes along with the words. */
export function cloneTts(text: string, lang: Lang, voice: Blob): Promise<Blob> {
  const f = new FormData();
  f.set('text', text); f.set('lang', lang); f.set('voice', voice, 'voice.wav');
  return call('clone', { method: 'POST', body: f }, 30_000).then((r) => r.blob());
}
/** A spoken note made into clean text by Sarvam Dictate. `names` are the book's names, so they come out spelled right. */
export async function dictateNote(blob: Blob, lang: Lang | 'auto', names: string[]): Promise<{ text: string; transcript: string; lang: string | null }> {
  const f = new FormData();
  f.set('file', blob, 'note.webm'); f.set('lang', lang); f.set('names', JSON.stringify(names));
  return call('note', { method: 'POST', body: f }, 30_000).then((r) => r.json());
}
export async function stt(blob: Blob, keyterms: string[]): Promise<{ text: string; lang: string | null }> {
  const f = new FormData();
  f.set('file', blob, 'voice');
  f.set('keyterms', JSON.stringify(keyterms));
  return (await call('stt', { method: 'POST', body: f }, 30_000)).json();
}
export const ask = (b: { kind: 'question' | 'explain' | 'meaning' | 'recap'; lang: Lang; said?: string; title: string; sentence: string; context: string; profile: string }): Promise<{ answer: string; inBook: boolean }> => post('ask', b).then((r) => r.json());
export const think = {
  points: (sentences: string[], lang: Lang): Promise<{ points: { point: string; sentence: number }[] }> => post('think', { kind: 'keypoints', sentences, lang }, 60_000).then((r) => r.json()),
  card: (passage: string, before: string, title: string, lang: Lang): Promise<{ question: string }> => post('think', { kind: 'card', passage, before, title, lang }).then((r) => r.json()),
  quotes: (said: string, points: string[], lang: Lang): Promise<{ quotes: string[] }> => post('think', { kind: 'quotes', said, points, lang }).then((r) => r.json()),
};
export const decide = {
  intent: (said: string, title: string): Promise<{ intent: string; p: number }> => post('decide', { kind: 'intent', said, title }, 15_000).then((r) => r.json()),
  points: (said: string, points: string[]): Promise<{ results: { mark: 'covered' | 'partly' | 'missed'; p: number }[] }> => post('decide', { kind: 'points', said, points }).then((r) => r.json()),
  recall: (said: string, question: string, passage: string): Promise<{ mark: 'yes' | 'partly' | 'no'; p: number }> => post('decide', { kind: 'recall', said, question, passage }).then((r) => r.json()),
};
export const translateText = (text: string, from: Lang, to: Lang): Promise<string> => post('translate', { text, from, to }).then((r) => r.json()).then((j) => j.text);

export interface ScanBlock { text: string; tag: string; box: [number, number, number, number] | null }
export interface ScanPage { blocks: ScanBlock[] }
export async function scanPages(pages: Blob[], lang: Lang | null, signal?: AbortSignal): Promise<ScanPage[]> {
  const f = new FormData();
  pages.forEach((p, i) => f.append('file', p, `page-${i}.jpg`));
  if (lang) f.set('lang', lang);
  const { job } = await (await call('scan', { method: 'POST', body: f }, 55_000)).json();
  const until = Date.now() + 240_000;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 2000));
    signal?.throwIfAborted();
    const s = await (await call(`scan?job=${encodeURIComponent(job)}`, {}, 30_000)).json();
    if (s.status === 'done') return s.pages;
    if (s.status === 'failed') throw new ApiError('bad');
  }
  throw new ApiError('busy');
}
