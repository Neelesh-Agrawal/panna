import { create } from 'zustand';
import { db, habit, uid, type Book, type Saved } from '../db/db';
import { LANG_SELF, detectLang, isLang, type Lang } from '../books/lang';
import { isChapterHeading } from '../books/chapters';
import { findNumber } from '../books/numbers';
import { rememberThis, saveHere } from '../memory/keep';
import { announce, appLang, confirm, go, promptLang, stateText, t, timesHeard, useApp } from '../app/store';
import { stateKey, type StateId } from '../strings/states';
import { en, type Key } from '../strings/en';
import { ApiError, ask, decide, dictateNote, stt } from './api';
import { canRecord, listen } from './listen';
import { findLang, normal, parseIntent, yesNo, type Intent, type IntentName } from './intents';
import * as player from './player';
import { usePlayer } from './player';
import { sound } from './sounds';
import { spellOut } from './spell';
import { book as reader, panna } from './voice';
import { pocketOff, pocketOn, presses, usePocket } from './pocket';

/**
 * The conversation. A "turn" is one exchange; starting a new one makes everything still running from
 * the last one stop at its next step, so a tap always wins.
 */
interface Talk {
  phase: 'idle' | 'listening' | 'hearing' | 'thinking' | 'speaking'; slow: boolean; said: string; caption: string;
  answer: { asked: string; text: string; lang: Lang } | null; problem: StateId | null; choice: { what: string; resolve: (yes: boolean) => void } | null;
}
export const useTalk = create<Talk>(() => ({ phase: 'idle', slow: false, said: '', caption: '', answer: null, problem: null, choice: null }));
const get = useTalk.getState, set = useTalk.setState;

/** How loud the listener is right now, read by the ink line on every frame. */
export const mic = { level: 0 };

let turn = 0;
let stopMic: AbortController | null = null;
let wasReading = false;
let justBegan = false;
let screenTap: (() => void) | null = null;
/** What "yes" means when the screen has just asked something. */
let onYes: (() => void) | null = null;

export const live = (n: number) => n === turn;
/** Starts a new turn and silences whatever was going on. */
export function begin(): number {
  turn++;
  stopMic?.abort('stop');
  stopMic = null;
  panna.stop();
  get().choice?.resolve(false);
  set({ phase: 'idle', slow: false, problem: null, choice: null, caption: '' });
  mic.level = 0;
  return turn;
}
export const cancel = () => void begin();
/** The speaker is finished now; don't wait for the silence. */
export const finishSpeaking = () => stopMic?.abort('finish');

/** A screen with its own conversation (review, tell-back…) takes the tap for itself while it is open. */
export function takeTaps(f: () => void) { screenTap = f; return () => { if (screenTap === f) screenTap = null; }; }

const settings = () => useApp.getState().profile?.settings;
export const handsFree = () => useApp.getState().profile?.kind === 'listen' && useApp.getState().touched;

/** Says something aloud. Resolves true if it was heard to the end. */
export async function say(text: string, lang: Lang = promptLang()): Promise<boolean> {
  const n = turn;
  if (!text) return true;
  set({ phase: 'speaking', caption: text });
  const how = await panna.play(text, lang, Math.min(1.25, settings()?.rate ?? 1));
  if (!live(n)) return false;
  set({ phase: 'idle' });
  if (how === 'novoice' || how === 'blocked') announce(text);
  return how !== 'stopped';
}
/** A message nobody asked for: spoken if Panna speaks its messages, otherwise left to the screen reader. */
export async function tell(key: Key, params?: Record<string, string | number>): Promise<boolean> {
  if (settings()?.prompts) return say(t(key, params));
  announce(t(key, params));
  return true;
}
const sayState = (id: StateId, params?: Record<string, string>) => say(stateText(id, params));

let micOk = false;
async function micReady(): Promise<boolean> {
  if (micOk) return true;
  if (!canRecord()) { set({ problem: 'oldBrowser' }); await sayState('oldBrowser'); return false; }
  const state = await navigator.permissions?.query({ name: 'microphone' as PermissionName }).then((p) => p.state, () => 'granted');
  if (state !== 'prompt') return true;
  // Explain before the browser asks. Listen only hears it; everyone else sees it.
  // Before there is a profile the first questions are spoken, so this one is too.
  if (settings()?.prompts ?? true) { const n = turn; await sayState('micAsk'); return live(n); }
  return confirm('micAsk');
}

export interface Said { text: string; lang: Lang; raw: string }
/** Listens once and returns the words, or null. What went wrong is in `problem`. */
export async function hear(o: { patience?: number; silence?: number; max?: number; chime?: boolean } = {}): Promise<Said | null> {
  const n = turn;
  if (!(await micReady()) || !live(n)) return null;
  if (o.chime !== false) await sound('listen');
  if (!live(n)) return null;
  const ctl = (stopMic = new AbortController());
  set({ phase: 'listening', problem: null, said: '' });
  const got = await listen({
    patience: o.patience ?? 8000, silence: o.silence ?? 1200, max: o.max ?? 15_000, signal: ctl.signal,
    onLevel: (l) => { mic.level = l; }, onSpeech: () => { if (live(n)) set({ phase: 'hearing' }); },
  });
  if (got.ok || got.why === 'silence') micOk = true;
  if (!live(n)) return null;
  if (!got.ok) {
    const problem = ({ silence: 'heardNothing', blocked: 'micBlocked', nomic: 'noMic', unsupported: 'oldBrowser', stopped: null } as const)[got.why];
    set({ phase: 'idle', problem });
    if (problem && problem !== 'heardNothing') await sayState(problem);
    return null;
  }
  set({ phase: 'thinking' });
  const b = usePlayer.getState().book;
  const terms = b ? [b.title, ...b.chapters.map((c) => c.title)].filter(Boolean) : [];
  try {
    const all = await Promise.all(got.parts.map((p) => stt(p, terms)));
    if (!live(n)) return null;
    const text = all.map((x) => x.text).filter(Boolean).join(' ').trim();
    const lang = all.map((x) => x.lang).find((l) => isLang(l)) as Lang | undefined;
    set({ phase: 'idle', said: text });
    if (!text) { set({ problem: 'heardNothing' }); return null; }
    return { text, raw: text, lang: lang ?? appLang() };
  } catch (e) {
    if (live(n)) await serviceProblem(e);
    return null;
  }
}
/** Explains, once and in plain words, why Panna can't answer. */
export async function serviceProblem(e: unknown) {
  const code = e instanceof ApiError ? e.code : 'busy';
  const id: StateId = code === 'offline' ? 'offline' : code === 'key' || code === 'credits' ? 'noKey' : 'busy';
  set({ phase: 'idle', problem: id });
  await sayState(id);
}

// ---------------------------------------------------------------- one tap, one key, one headphone button

export function interrupt() {
  if (screenTap) return screenTap();
  const { phase } = get();
  if (phase === 'listening' || phase === 'hearing') { begin(); wasReading = false; announce(t('pl.pause')); return; }
  if (phase === 'idle') { wasReading = player.isReading(); justBegan = reader.el.currentTime < 1.5; }
  player.pause();
  const n = begin();
  set({ answer: null });
  void converse(n, false);
}
export function headphone() {
  if (settings()?.headphone === 'pause') return player.toggle();
  if (player.isReading() || get().phase !== 'idle' || !usePlayer.getState().book || screenTap) return interrupt();
  void player.play();
}
/** Pocket mode: one press always talks (even when paused), two presses pause or go on, with nothing said in between. */
const pocketPress = presses(() => interrupt(), () => {
  const reading = player.isReading();
  begin();
  wasReading = false;
  if (reading) { player.pause(); announce(t('pl.pause')); } else void player.play();
});
player.whenHeadphone(() => (usePocket.getState().on ? pocketPress() : headphone()));

/** Goes into pocket mode, says how it works, and carries on reading if it was reading. */
export async function enterPocket(resume = player.isReading()) {
  player.pause();
  const n = begin();
  await pocketOn();
  if (!(await say(t(usePocket.getState().awake ? 'pk.on' : 'pk.onNoLock')))) return;
  if (live(n) && resume) void player.play();
}
export async function leavePocket() {
  pocketOff();
  await say(t('pk.off'));
}

async function converse(n: number, waiting: boolean): Promise<void> {
  for (let misses = 0; ;) {
    const h = await hear({ patience: waiting ? Infinity : 8000, chime: !waiting || misses < 2 });
    if (!live(n)) return;
    if (!h) {
      const p = get().problem;
      if (p && p !== 'heardNothing') { if (wasReading) back(); return; } // it was explained; asking again would not help
      return settle('same', n);
    }
    const out = await handle(h, n);
    if (!live(n)) return;
    if (out !== 'missed') return settle(out, n);
    set({ problem: 'notUnderstood' });
    void sound('unsure');
    if (misses++ < 2) { await sayState('notUnderstood'); if (!live(n)) return; }
    else if (!waiting) return settle('same', n);
  }
}
/** For typing instead of speaking. */
export async function typed(text: string) {
  if (!text.trim()) return;
  if (get().phase === 'idle') wasReading = player.isReading();
  player.pause();
  const n = begin();
  set({ said: text, answer: null });
  const out = await handle({ text, raw: text, lang: detectLang(text) === 'en-IN' && appLang() !== 'en-IN' ? appLang() : detectLang(text) }, n);
  if (!live(n)) return;
  if (out === 'missed') { set({ problem: 'notUnderstood' }); await sayState('notUnderstood'); } else void settle(out, n);
}

/** go: read on. same: read on if it was reading. stay: remain paused. moved: another screen has taken over. */
type Out = 'go' | 'same' | 'stay' | 'moved' | 'missed';
const back = () => { const { s } = usePlayer.getState(); wasReading = false; player.goSentence(s, true); };
async function settle(out: Out, n: number): Promise<void> {
  if (out === 'moved') return;
  if (out === 'go' || (out === 'same' && wasReading)) return back();
  wasReading = false;
  if (handsFree() && live(n)) return converse(n, true);
}
/** Listen only: speak the screen's prompt, then keep listening with nothing more to press. */
export async function standBy(prompt: string, yes: (() => void) | null = null) {
  const n = begin();
  onYes = yes;
  if (prompt && !(await say(prompt))) return;
  if (live(n) && handsFree()) await converse(n, true);
}

// ---------------------------------------------------------------- understanding

async function handle(h: Said, n: number): Promise<Out> {
  let intent = parseIntent(h.text);
  const yes = intent ? null : yesNo(h.text);
  if (onYes && (yes || intent?.name === 'resume')) { const f = onYes; onYes = null; f(); return 'moved'; }
  onYes = null;
  if (yes !== null) intent = { name: yes ? 'resume' : 'pause' };
  if (!intent && useApp.getState().route.at === 'library' && /sample|नमूना|namuna|सैंपल/i.test(h.text)) intent = { name: 'open', word: 'sample' };
  if (!intent) {
    set({ phase: 'thinking' });
    let guess;
    try {
      guess = await decide.intent(h.text, usePlayer.getState().book?.title ?? '');
    } catch (e) {
      if (!live(n)) return 'stay';
      if (e instanceof ApiError && e.code !== 'answer') { await serviceProblem(e); return 'same'; }
      return 'missed';
    }
    if (!live(n)) return 'stay';
    set({ phase: 'idle' });
    if (guess.intent === 'other') return 'missed';
    const sure = h.lang === 'en-IN' || h.lang === 'hi-IN' ? 0.6 : 0.75;
    intent = { name: guess.intent as IntentName };
    if (guess.p < sure && !(await meant(intent.name, n))) return live(n) ? 'missed' : 'stay';
    if (!live(n)) return 'stay';
  }
  return act(intent, h, n);
}
async function meant(name: IntentName, n: number): Promise<boolean> {
  const key = `in.${name}`;
  const what = key in en ? t(key as Key) : name;
  const tapped = new Promise<boolean>((resolve) => set({ choice: { what, resolve } }));
  const spoken = (async () => {
    if (!(await say(t('talk.meant', { what })))) return tapped;
    const h = await hear({ patience: 8000 });
    return h ? (yesNo(h.text) ?? false) : tapped.then((x) => x);
  })();
  const yes = await Promise.race([tapped, spoken]);
  if (live(n)) { stopMic?.abort('stop'); panna.stop(); set({ choice: null, phase: 'idle' }); }
  return yes && live(n);
}

/** Chapter 6 means the one called "Chapter 6", which may not be the sixth in a book with a preface. */
export function chapterIndex(b: Book, num: number): number {
  const named = b.chapters.findIndex((c) => isChapterHeading(c.title) && findNumber(c.title) === num);
  return named >= 0 ? named : num >= 1 && num <= b.chapters.length ? num - 1 : -1;
}
const oneMore = async (key: Key) => { if (!(await say(t(key)))) return null; return hear({ patience: 8000 }); };

async function act(intent: Intent, h: Said, n: number): Promise<Out> {
  const { book: b, ch, s } = usePlayer.getState();
  const needs: IntentName[] = ['note', 'pocket', 'resume', 'next', 'back', 'chapter', 'meaning', 'explain', 'question', 'save', 'remember', 'recap', 'tellback', 'translate', 'original', 'sleep'];
  if (!b && needs.includes(intent.name)) {
    if (intent.name === 'resume') { const last = await lastBook(); if (last) { await openAndRead(last.id); return 'moved'; } }
    if (!b && useApp.getState().route.at === 'review') return 'missed';
    await say(t('talk.openFirst'));
    return 'stay';
  }
  switch (intent.name) {
    case 'pause': return 'stay';
    case 'resume': return 'go';
    case 'next': player.goSentence(s + 1, false); return 'go';
    case 'back': player.goSentence(wasReading && justBegan ? s - 1 : s, false); return 'go';
    case 'chapter': {
      let to = intent.step ? ch + intent.step : intent.n ? chapterIndex(b!, intent.n) : -1;
      if (!intent.step && intent.n === undefined) { const r = await oneMore('talk.whichChapter'); if (!r) return 'same'; const k = findNumber(r.text); to = k ? chapterIndex(b!, k) : -1; }
      if (!live(n)) return 'stay';
      if (to < 0 || to >= b!.chapters.length) { await say(intent.step === 1 ? t('pl.lastChapter') : intent.step === -1 ? t('pl.firstChapter') : t('pl.chapterRange', { n: b!.chapters.length })); return 'same'; }
      await player.goChapter(to, false);
      const title = b!.chapters[to].title;
      if (title) await say(title, detectLang(title));
      return 'go';
    }
    case 'faster': case 'slower': case 'speed': {
      const now = settings()?.rate ?? 1;
      const r = player.setRate(intent.name === 'speed' ? (intent.n ?? 1) : now + (intent.name === 'faster' ? 0.15 : -0.15));
      await say(t('pl.speedNow', { n: r }));
      return 'same';
    }
    case 'sleep': player.setSleep(intent.n ?? 20); await say(t('pl.sleepSet', { n: intent.n ?? 20 })); return 'same';
    case 'save': await saveHere(justBegan && wasReading); await say(t('talk.saved')); return 'same';
    case 'remember': { const row = await saveHere(justBegan && wasReading); if (row) await rememberThis(row); await say(t('talk.remember')); return 'same'; }
    case 'meaning': case 'explain': case 'question': case 'recap': return answer(intent.name, h, n);
    case 'tellback': go({ at: 'tell', id: b!.id }); return 'moved';
    case 'spell': {
      let word = intent.word;
      if (!word) { if (b && !handsFree()) { go({ at: 'spell', id: b.id }); return 'moved'; } word = (await oneMore('talk.whichWord'))?.text; }
      if (!word || !live(n)) return 'same';
      await spellOut(word, h.lang);
      return 'same';
    }
    case 'translate': {
      const to = intent.lang ?? findLang((await oneMore('talk.whichLang'))?.text ?? '');
      if (!to || !live(n)) return 'same';
      player.hearIn(to);
      await say(t('pl.nowIn', { lang: LANG_SELF[to] }));
      return 'go';
    }
    case 'original': player.hearIn(null); return 'go';
    case 'note': { const row = await saveHere(justBegan && wasReading); if (row && live(n)) await noteFor(row); return 'same'; }
    case 'pocket': if (usePocket.getState().on) { await leavePocket(); return 'same'; } void enterPocket(wasReading); return 'moved';
    case 'library': go({ at: 'library' }); return 'moved';
    case 'scan': go({ at: 'scan' }); return 'moved';
    case 'saved': go({ at: 'saved' }); return 'moved';
    case 'review': go({ at: 'review' }); return 'moved';
    case 'settings': go({ at: 'settings' }); return 'moved';
    case 'habit': { const p = useApp.getState().profile; await say(t('talk.habit', { n: p ? (await habit(p.id)).minutes : 0 })); return 'same'; }
    case 'help': await say(t('talk.help')); return 'same';
    case 'open': {
      if (/^(sample|नमूना)$/.test(intent.word ?? '')) { const { addSample } = await import('../books/add'); await openAndRead(await addSample(appLang() === 'hi-IN' ? 'hi' : 'en')); return 'moved'; }
      const found = await findBook(intent.word ?? '');
      if (found) { await openAndRead(found.id); return 'moved'; }
      const inBook = b?.chapters.findIndex((c) => close(c.title, intent.word ?? '')) ?? -1;
      if (inBook >= 0) { await player.goChapter(inBook, false); return 'go'; }
      const all = await myBooks();
      await say(all.length ? t('lib.missing', { list: all.slice(0, 5).map((x) => x.title).join(', ') }) : t('lib.sayFirst'));
      return 'same';
    }
    default: return 'missed';
  }
}

// ---------------------------------------------------------------- spoken notes

/**
 * Records the reader's own thought about a saved line and keeps it beside the line, made into clean text by
 * Sarvam Dictate (fillers, repeats and false starts go). Panna reads the note back so they know it was heard.
 */
export async function noteFor(row: Saved): Promise<boolean> {
  const n = turn;
  if (!(await say(t('note.ask')))) return false;
  if (!(await micReady()) || !live(n)) return false;
  await sound('listen');
  if (!live(n)) return false;
  const ctl = (stopMic = new AbortController());
  set({ phase: 'listening', problem: null, said: '' });
  const got = await listen({ patience: 8000, silence: 2000, max: 22_000, signal: ctl.signal, onLevel: (l) => { mic.level = l; }, onSpeech: () => { if (live(n)) set({ phase: 'hearing' }); } });
  if (!live(n)) return false;
  if (!got.ok) {
    set({ phase: 'idle', problem: got.why === 'silence' ? 'heardNothing' : got.why === 'blocked' ? 'micBlocked' : got.why === 'nomic' ? 'noMic' : null });
    if (got.why === 'silence') await say(t('note.none'));
    return false;
  }
  set({ phase: 'thinking' });
  const b = await db.books.get(row.bookId);
  try {
    // The reader may speak a different language from the book's, so Dictate finds it.
    const r = await dictateNote(got.parts[0], 'auto', b ? [b.title, ...b.chapters.map((c) => c.title)].filter(Boolean).slice(0, 20) : []);
    if (!live(n)) return false;
    set({ phase: 'idle' });
    if (!r.text) { await say(t('note.none')); return false; }
    await db.saved.update(row.id, { note: r.text, noteRaw: r.transcript, noteAt: Date.now() });
    void sound('saved');
    if (await say(t('note.saved'))) await say(r.text, detectLang(r.text));
    return true;
  } catch (e) {
    if (live(n)) await serviceProblem(e);
    return false;
  }
}

// ---------------------------------------------------------------- answers from the book

const ROOM = 14_000;
/** The book up to and including this sentence, never past it, so an answer can't spoil what comes next. */
export async function textSoFar(b: Book, ch: number, s: number): Promise<string> {
  let out = '';
  for (let c = ch; c >= 0 && out.length < ROOM; c--) {
    const row = await db.chapters.get(`${b.id}:${c}`);
    if (!row) break;
    const part = (c === ch ? row.sentences.slice(0, s + 1) : row.sentences).map((x) => x.t).join(' ');
    out = `${row.title}\n${part}\n\n${out}`;
  }
  return out.slice(-ROOM);
}

async function answer(kind: 'question' | 'explain' | 'meaning' | 'recap', h: Said, n: number): Promise<Out> {
  const { book: b, ch, s, list } = usePlayer.getState();
  if (!b) return 'stay';
  set({ phase: 'thinking', slow: false });
  let speakingSlow: Promise<unknown> = Promise.resolve();
  const slow = setTimeout(() => {
    if (!live(n)) return;
    set({ slow: true });
    if (settings()?.prompts) speakingSlow = say(t(stateKey('slow', 't'))).then(() => { if (live(n)) set({ phase: 'thinking' }); });
  }, 3000);
  try {
    const { answer: text } = await ask({ kind, lang: h.lang, said: h.raw, title: b.title, sentence: list[s]?.t ?? '', context: await textSoFar(b, ch, s), profile: useApp.getState().profile?.kind ?? 'busy' });
    clearTimeout(slow);
    await speakingSlow;
    if (!live(n)) return 'stay';
    const lang = detectLang(text) === 'hi-IN' && h.lang === 'mr-IN' ? 'mr-IN' : detectLang(text);
    set({ answer: { asked: h.raw, text, lang }, slow: false });
    void db.notes.add({ id: uid(), profileId: b.profileId, bookId: b.id, ch, s, asked: h.raw, answer: text, lang, at: Date.now() });
    await say(text, lang);
    return 'same';
  } catch (e) {
    clearTimeout(slow);
    if (!live(n)) return 'stay';
    set({ slow: false });
    await serviceProblem(e);
    return 'same';
  }
}
export async function askRecap() {
  const { s } = usePlayer.getState();
  player.pause();
  const n = begin();
  wasReading = false;
  if (s < 0) return;
  const out = await answer('recap', { text: '', raw: t('pl.recap'), lang: appLang() }, n);
  if (live(n)) void settle(out, n);
}

// ---------------------------------------------------------------- books

const myBooks = () => db.books.where('profileId').equals(useApp.getState().profile?.id ?? '').toArray();
const lastBook = async () => (await myBooks()).sort((a, b) => b.openedAt - a.openedAt)[0];
function close(title: string, said: string): boolean {
  const a = normal(title), b = normal(said);
  if (!a || !b) return false;
  if (a.includes(b) || b.includes(a)) return true;
  const words = b.split(' ').filter((w) => w.length > 2);
  return words.length > 0 && words.filter((w) => a.includes(w)).length / words.length >= 0.6;
}
const findBook = async (said: string) => (await myBooks()).find((b) => close(b.title, said));

export async function openAndRead(id: string) {
  const opening = begin();
  if (!(await player.openBook(id)) || !live(opening)) return;
  go({ at: 'read', id });
  // The screen being left ends its own conversation as it closes. Let it, then start this one.
  await new Promise((r) => setTimeout(r, 60));
  if (usePlayer.getState().book?.id !== id) return;
  const n = begin();
  const { book: b, ch } = usePlayer.getState();
  if (settings()?.prompts && b) {
    if (!(await say(t('lib.opened', { title: b.title })))) return;
    const title = b.chapters[ch]?.title;
    if (title && title !== b.title && !(await say(title, detectLang(title)))) return;
    if (timesHeard('hintTalk') < 2 && !(await say(t('pl.hintTalk')))) return;
  }
  if (live(n)) void player.play();
}

// ---------------------------------------------------------------- end of a chapter

player.whenChapterEnds((last) => void (async () => {
  const s = settings(), b = usePlayer.getState().book;
  if (!s || !b) return;
  if (s.atEnd === 'continue' && !last) { await player.goChapter(usePlayer.getState().ch + 1, true); return; }
  const n = begin();
  wasReading = false;
  const mayListen = handsFree() || (await navigator.permissions?.query({ name: 'microphone' as PermissionName }).then((p) => p.state === 'granted', () => false));
  if (!live(n)) return;
  if (!s.prompts && !mayListen) return; // the page shows both choices
  if (!(await sayState(last ? 'bookEnd' : 'chapterEnd'))) return;
  const h = mayListen ? await hear({ patience: 8000 }) : null;
  if (!live(n)) return;
  const wants = h && (parseIntent(h.text)?.name ?? (yesNo(h.text) ? 'tellback' : null));
  if (wants === 'tellback' || (h && /batat|bataun|बता|tell/i.test(h.text))) return go({ at: 'tell', id: b.id });
  if (h && wants && !['resume', 'next', 'chapter'].includes(wants)) { const out = await handle(h, n); if (live(n)) void settle(out, n); return; }
  if (!last && !(h && yesNo(h.text) === false && !wants)) { await player.goChapter(usePlayer.getState().ch + 1, false); if (live(n)) void player.play(); return; }
  void settle('stay', n);
})());
