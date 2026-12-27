import { create } from 'zustand';
import { addListening, db, type Book } from '../db/db';
import type { Sentence } from '../books/chapters';
import { LANG_SELF, type Lang } from '../books/lang';
import { announce, setSettings, stateText, t, toast, useApp } from '../app/store';
import { stateKey } from '../strings/states';
import { translateText } from './api';
import { book as reader, getClip } from './voice';

export type Status = 'idle' | 'loading' | 'playing' | 'paused' | 'chapterEnd' | 'bookEnd';
interface P {
  book: Book | null; ch: number; s: number; list: Sentence[]; status: Status; seconds: number;
  /** Set when the book is being heard in another language. */
  into: Lang | null; words: Record<string, string>; sleepAt: number | null | 'chapter'; problem: 'tapToStart' | 'interrupted' | 'noVoice' | null; dogEar: boolean;
}
const fresh = { book: null, ch: 0, s: 0, list: [], status: 'idle' as Status, seconds: 0, into: null, words: {}, sleepAt: null, problem: null, dogEar: false };
export const usePlayer = create<P>(() => ({ ...fresh }));
const get = usePlayer.getState, set = usePlayer.setState;

let token = 0;
let onEnd: (last: boolean) => void = () => {};
export const whenChapterEnds = (f: (last: boolean) => void) => { onEnd = f; };
const rate = () => useApp.getState().profile?.settings.rate ?? 1;

export async function openBook(id: string): Promise<boolean> {
  if (get().book?.id === id && get().list.length) return true;
  close();
  const my = token;
  const b = await db.books.get(id);
  const row = b && (await db.chapters.get(`${id}:${b.place.ch}`));
  if (!b || !row || my !== token) return false;
  const away = Date.now() - b.openedAt > 864e5 && (b.place.ch > 0 || b.place.s > 0);
  const place = b.finished ? { ch: 0, s: 0 } : b.place;
  const list = place.ch === b.place.ch ? row.sentences : ((await db.chapters.get(`${id}:${place.ch}`))?.sentences ?? row.sentences);
  if (my !== token) return false;
  set({ ...fresh, book: b, ch: place.ch, s: Math.min(place.s, list.length - 1), list, status: 'paused', dogEar: away });
  void db.books.update(id, { openedAt: Date.now(), finished: false });
  return true;
}
export function close() { token++; reader.stop(); set({ ...fresh }); media(); }

function remember() {
  const { book, ch, s } = get();
  if (!book) return;
  void db.books.update(book.id, { place: { ch, s } });
  set({ book: { ...book, place: { ch, s } } });
}

/** The words to read for a sentence, translated first if the book is being heard in another language. */
async function wordsOf(x: Sentence): Promise<{ text: string; lang: Lang }> {
  const { book, into } = get();
  if (!book || !into || into === book.lang) return { text: x.t, lang: book?.lang ?? 'en-IN' };
  const key = `${into}|${x.t}`;
  const have = get().words[x.id] ?? (await db.translations.get(key))?.text;
  if (have) { if (!get().words[x.id]) set((p) => ({ words: { ...p.words, [x.id]: have } })); return { text: have, lang: into }; }
  const text = await translateText(x.t, book.lang, into);
  void db.translations.put({ key, text });
  if (get().into === into && get().book?.id === book.id) set((p) => ({ words: { ...p.words, [x.id]: text } }));
  return { text, lang: into };
}

/** Gets the next few sentences ready, and never more: audio is what costs money. */
function ahead() {
  const { list, s } = get();
  for (const x of list.slice(s + 1, s + 4)) void wordsOf(x).then((w) => getClip(w.text, w.lang, true)).catch(() => {});
}

export async function play(): Promise<void> {
  const st = get();
  if (!st.book || st.status === 'playing' || st.status === 'loading') return;
  set({ problem: null });
  if (st.status === 'paused' && reader.resume()) { set({ status: 'playing' }); media(); return; }
  if (st.status === 'bookEnd') { await goChapter(0, false); }
  await run();
}

async function run() {
  const my = ++token;
  reader.stop();
  while (my === token) {
    const { list, s, book: b } = get();
    const x = list[s];
    if (!b || !x) return;
    set({ status: 'loading' });
    media();
    let w;
    try {
      w = await wordsOf(x);
    } catch {
      if (my !== token) return;
      set({ into: null, words: {} });
      toast('busy');
      w = { text: x.t, lang: b.lang };
    }
    if (my !== token) return;
    ahead();
    const began = Date.now();
    const how = await reader.play(w.text, w.lang, rate(), (seconds) => { if (my === token) { set({ status: 'playing', seconds }); media(); } });
    if (my !== token) return;
    if (how === 'blocked' || how === 'novoice') {
      const problem = how === 'blocked' ? 'tapToStart' : 'noVoice';
      set({ status: 'paused', problem });
      announce(stateText(problem, { lang: LANG_SELF[w.lang] }));
      media();
      return;
    }
    if (how === 'stopped') { set({ status: 'paused' }); media(); return; }
    const pid = useApp.getState().profile?.id;
    if (pid) void addListening(pid, Math.min(60, (Date.now() - began) / 1000));
    const sleepy = get().sleepAt;
    if (s + 1 < list.length) {
      set({ s: s + 1 });
      remember();
      if (typeof sleepy === 'number' && Date.now() >= sleepy) return sleepNow();
    } else {
      const last = get().ch + 1 >= b.chapters.length;
      if (sleepy === 'chapter' || (typeof sleepy === 'number' && Date.now() >= sleepy)) return sleepNow();
      token++;
      set({ status: last ? 'bookEnd' : 'chapterEnd' });
      if (last) { void db.books.update(b.id, { finished: true }); set({ book: { ...b, finished: true } }); }
      announce(t(stateKey(last ? 'bookEnd' : 'chapterEnd', 't')));
      media();
      onEnd(last);
      return;
    }
  }
}
function sleepNow() { token++; set({ status: 'paused', sleepAt: null }); announce(t('pl.slept')); media(); }

export function pause() {
  const { status } = get();
  if (status === 'loading') { token++; reader.stop(); set({ status: 'paused' }); }
  else if (status === 'playing') { reader.pause(); set({ status: 'paused' }); }
  media();
}
export const isReading = () => ['playing', 'loading'].includes(get().status);
export const toggle = () => (isReading() ? pause() : void play());

/** Moves the place. Keeps reading if it was reading. */
export function goSentence(s: number, start = isReading()) {
  const { list } = get();
  token++;
  reader.stop();
  set({ s: Math.max(0, Math.min(list.length - 1, s)), status: 'paused', problem: null });
  remember();
  if (start) void run(); else media();
}
export async function goChapter(ch: number, start = isReading()): Promise<boolean> {
  const { book: b } = get();
  if (!b || ch < 0 || ch >= b.chapters.length) return false;
  const my = ++token;
  reader.stop();
  const row = await db.chapters.get(`${b.id}:${ch}`);
  if (!row || my !== token) return false;
  set({ ch, s: 0, list: row.sentences, words: {}, status: 'paused', problem: null, dogEar: false });
  remember();
  if (start) void run(); else media();
  return true;
}
export function next() { const { s, list, ch } = get(); if (s + 1 < list.length) goSentence(s + 1); else void goChapter(ch + 1); }
export function prev() {
  const { s, ch } = get();
  // Like a music player: early in a sentence goes to the one before, later goes to its start.
  if (reader.el.currentTime > 2.5 && isReading()) return goSentence(s);
  if (s > 0) return goSentence(s - 1);
  if (ch > 0) void goChapter(ch - 1);
}
export function back15() {
  const { s, list } = get();
  if (reader.busy && reader.el.currentTime > 15 * rate()) { reader.el.currentTime -= 15 * rate(); return; }
  let left = 15 - reader.el.currentTime / rate(), i = s;
  while (left > 0 && i > 0) left -= list[--i].t.length / 14 / rate();
  goSentence(i);
}
export function setRate(r: number) { const v = Math.min(2, Math.max(0.75, Math.round(r * 100) / 100)); setSettings({ rate: v }); reader.setRate(v); return v; }
export function hearIn(lang: Lang | null) {
  const { book: b } = get();
  const was = isReading();
  token++;
  reader.stop();
  set({ into: lang && lang !== b?.lang ? lang : null, words: {}, status: 'paused' });
  if (was) void run();
  // Paused: show at least this line in the new language, so the choice is seen to work.
  else if (get().into && get().list[get().s]) wordsOf(get().list[get().s]).catch(() => {});
}
export const setSleep = (m: number | 'chapter' | null) => set({ sleepAt: typeof m === 'number' ? Date.now() + m * 60_000 : m });
export const currentWords = () => { const { list, s, words, into, book: b } = get(); const x = list[s]; return x ? { text: words[x.id] ?? x.t, lang: (words[x.id] && into) || b!.lang } : null; };

reader.onInterrupted = () => { if (get().status !== 'playing') return; set({ status: 'paused', problem: 'interrupted' }); announce(stateText('interrupted')); media(); };

// Lock screen and headphones
let onHeadphone: () => void = toggle;
export const whenHeadphone = (f: () => void) => { onHeadphone = f; };
export function media() {
  const ms = navigator.mediaSession;
  if (!ms) return;
  const { book: b, ch, status } = get();
  ms.playbackState = !b ? 'none' : status === 'playing' || status === 'loading' ? 'playing' : 'paused';
  if (!b) { ms.metadata = null; return; }
  const title = b.chapters[ch]?.title || t('lib.chapterOf', { n: ch + 1, total: b.chapters.length });
  if (ms.metadata?.title !== title || ms.metadata.album !== b.title) {
    ms.metadata = new MediaMetadata({ title, album: b.title, artist: b.author ?? 'Panna', artwork: [{ src: '/icon-512.png', sizes: '512x512', type: 'image/png' }] });
  }
}
const on = (a: MediaSessionAction, f: () => void) => { try { navigator.mediaSession?.setActionHandler(a, f); } catch { /* this browser lacks that button */ } };
on('play', () => onHeadphone());
on('pause', () => onHeadphone());
on('nexttrack', next);
on('previoustrack', prev);
on('seekbackward', back15);
