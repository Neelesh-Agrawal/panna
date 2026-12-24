import { create } from 'zustand';
import { db } from '../db/db';
import { detectLang, type Lang } from '../books/lang';
import { go, t } from '../app/store';
import { decide, think } from '../engine/api';
import * as player from '../engine/player';
import { usePlayer } from '../engine/player';
import { begin, handsFree, hear, live, say, serviceProblem, useTalk } from '../engine/talk';
import { parseIntent, yesNo } from '../engine/intents';
import { cardForMissed } from './keep';
import { checkQuote } from './quotecheck';

export interface Told { point: string; mark: 'covered' | 'partly' | 'missed'; quote: string | null; lang: Lang }
interface Tell { phase: 'idle' | 'asking' | 'speaking' | 'judging' | 'result' | 'silent' | 'problem'; said: string; points: Told[]; chapter: string }
export const useTell = create<Tell>(() => ({ phase: 'idle', said: '', points: [], chapter: '' }));
const set = useTell.setState;

const LONGEST_PART = 80;
/** The part to tell back: this chapter as far as it was heard, or its last stretch when it is long. */
function part() {
  const { book, ch, s, list, status } = usePlayer.getState();
  if (!book) return null;
  const heard = status === 'chapterEnd' || status === 'bookEnd' || s < 3 ? list.length : s + 1;
  const from = Math.max(0, heard - LONGEST_PART);
  return { book, ch, from, list: list.slice(from, heard), chapter: book.chapters[ch].title };
}
type Part = NonNullable<ReturnType<typeof part>>;

async function keyPoints(p: Part) {
  const key = `${p.book.id}:${p.ch}:${p.from}-${p.list.length}`;
  const have = await db.points.get(key);
  if (have) return have.points;
  const { points } = await think.points(p.list.map((x) => x.t), p.book.lang);
  await db.points.put({ key, points });
  return points;
}

export async function tellBack(): Promise<void> {
  const p = part();
  if (!p) return go({ at: 'library' });
  player.pause();
  const n = begin();
  set({ phase: 'asking', said: '', points: [], chapter: p.chapter });
  // Fetched while the question is being asked, so nobody waits for it later.
  const ready = keyPoints(p);
  ready.catch(() => {});
  await say(t('tb.ask'));
  if (!live(n)) return;
  set({ phase: 'speaking' });
  const h = await hear({ patience: handsFree() ? 30_000 : 15_000, silence: 4000, max: 120_000 });
  if (!live(n)) return;
  if (!h) { const pr = useTalk.getState().problem; set({ phase: pr && pr !== 'heardNothing' ? 'problem' : 'silent' }); return afterwards(n); }
  await judge(p, h.text, ready, n);
}
/** The same thing for someone who would rather write. */
export async function tellBackTyped(text: string) {
  const p = part();
  if (!p || !text.trim()) return;
  const n = begin();
  await judge(p, text.trim(), keyPoints(p), n);
}

async function judge(p: Part, said: string, ready: ReturnType<typeof keyPoints>, n: number) {
  set({ phase: 'judging', said });
  let told: Told[];
  let points;
  try {
    points = await ready;
    const { results } = await decide.points(said, points.map((x) => x.point));
    const good = points.filter((_, i) => results[i].mark !== 'missed');
    // Quotes are a kindness, not a need: without them the feedback still stands.
    const quotes = good.length ? await think.quotes(said, good.map((x) => x.point), p.book.lang).then((r) => r.quotes, () => []) : [];
    told = points.map((x, i) => ({ point: x.point, mark: results[i].mark, lang: detectLang(x.point), quote: results[i].mark === 'missed' ? null : checkQuote(quotes[good.indexOf(x)] ?? '', said) }));
  } catch (e) {
    if (!live(n)) return;
    set({ phase: 'problem' });
    await serviceProblem(e);
    return;
  }
  if (!live(n)) return;
  for (const [i, x] of told.entries()) {
    if (x.mark !== 'missed') continue;
    const at = points[i].sentence, line = p.list[at];
    if (line) await cardForMissed({ profileId: p.book.profileId, bookId: p.book.id, ch: p.ch, sid: line.id, point: x.point, passage: line.t, before: p.list.slice(Math.max(0, at - 4), at).map((y) => y.t).join(' '), title: p.book.title, chapter: p.chapter, lang: p.book.lang });
  }
  // What they got right comes first.
  told.sort((a, b) => ['covered', 'partly', 'missed'].indexOf(a.mark) - ['covered', 'partly', 'missed'].indexOf(b.mark));
  set({ phase: 'result', points: told });
  await feedback(told);
  if (live(n)) await afterwards(n);
}

async function feedback(told: Told[]) {
  const by = (m: Told['mark']) => told.filter((x) => x.mark === m);
  const covered = by('covered'), missed = by('missed'), partly = by('partly');
  if (!(await say(t('tb.score', { n: covered.length, total: told.length })))) return;
  const quoted = [...covered, ...partly].filter((x) => x.quote).slice(0, 2);
  if (quoted.length) {
    if (!(await say(t('tb.covered')))) return;
    for (const x of quoted) if (!(await say(x.quote!, detectLang(x.quote!)))) return;
  }
  if (partly.length) { if (!(await say(t('rev.half')))) return; for (const x of partly) if (!(await say(x.point, x.lang))) return; }
  if (missed.length) {
    if (!(await say(t('tb.missed')))) return;
    for (const x of missed) if (!(await say(x.point, x.lang))) return;
    await say(t('tb.later'));
  } else if (!partly.length) await say(t('tb.all'));
}

export async function onward() {
  const { ch, book, status } = usePlayer.getState();
  begin();
  if (!book) return go({ at: 'library' });
  go({ at: 'read', id: book.id });
  if (status === 'chapterEnd' && ch + 1 < book.chapters.length) await player.goChapter(ch + 1, true);
  else if (status !== 'bookEnd') player.goSentence(usePlayer.getState().s, true);
}
async function afterwards(n: number) {
  if (!handsFree()) return;
  if (!(await say(t('talk.goOn')))) return;
  const h = await hear({ patience: 12_000 });
  if (!live(n)) return;
  if (h && parseIntent(h.text)?.name === 'tellback') return tellBack();
  if (h && (parseIntent(h.text)?.name === 'library' || yesNo(h.text) === false)) return go({ at: 'library' });
  await onward();
}
