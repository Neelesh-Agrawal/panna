import { create } from 'zustand';
import { db, type Card } from '../db/db';
import { detectLang, type Lang } from '../books/lang';
import { go, t, useApp } from '../app/store';
import { ApiError, decide } from '../engine/api';
import { begin, handsFree, hear, live, say, useTalk } from '../engine/talk';
import { parseIntent } from '../engine/intents';
import { sound } from '../engine/sounds';
import { dayFrom, isDue, schedule, type Mark } from './leitner';

interface Review { phase: 'idle' | 'asking' | 'hearing' | 'judging' | 'shown' | 'self' | 'done'; cards: Card[]; i: number; said: string; mark: Mark | null; days: number | null; right: number }
const fresh: Review = { phase: 'idle', cards: [], i: 0, said: '', mark: null, days: null, right: 0 };
export const useReview = create<Review>(() => fresh);
const get = useReview.getState, set = useReview.setState;

export const myCards = (profileId: string) => db.cards.where('profileId').equals(profileId).toArray();
export const dueCards = async (profileId: string) => (await myCards(profileId)).filter((c) => isDue(c, Date.now())).sort((a, b) => a.due - b.due);

export async function startReview() {
  const p = useApp.getState().profile;
  if (!p) return;
  const cards = await dueCards(p.id);
  set({ ...fresh, cards });
  if (cards.length) await askCard();
}

async function askCard() {
  const n = begin();
  const { cards, i } = get();
  const c = cards[i];
  if (!c) return finish(n);
  set({ phase: 'asking', said: '', mark: null, days: null });
  if (!(await say(c.question, detectLang(c.question)))) return;
  if (live(n)) await answerCard(n);
}
/** Listens for an answer. Without a service to judge it, the reader sees the line and decides. */
export async function answerCard(n = begin()) {
  set({ phase: 'hearing' });
  const h = await hear({ patience: handsFree() ? 20_000 : 10_000, silence: 1800, max: 30_000 });
  if (!live(n)) return;
  if (!h) return void (await reveal(n));
  const wants = parseIntent(h.text)?.name;
  if (wants === 'library') return go({ at: 'library' });
  if (wants === 'back') return askCard();
  const c = get().cards[get().i];
  set({ phase: 'judging', said: h.text });
  try {
    const { mark } = await decide.recall(h.text, c.question, c.passage);
    if (live(n)) await grade(mark, n);
  } catch (e) {
    if (!live(n)) return;
    if (!(e instanceof ApiError)) throw e;
    await reveal(n);
  }
}
export async function reveal(n = begin()) {
  const c = get().cards[get().i];
  set({ phase: 'self' });
  if (!(await say(c.passage, c.lang as Lang)) || !handsFree()) return;
  // With hands full or eyes closed, "I forgot" and "I remembered" work by voice too.
  if (!(await say(`${t('rev.self')} ${t('rev.knew')}? ${t('rev.forgot')}?`))) return;
  const h = await hear({ patience: 15_000 });
  if (live(n)) await grade(h && /remember|knew|yes|याद था|हाँ|हां|haan|yaad tha/i.test(h.text) ? 'yes' : 'no', n, true);
}
export async function grade(mark: Mark, n = begin(), seen = false) {
  const { cards, i, right } = get();
  const c = cards[i];
  const next = schedule(c, mark, Date.now());
  await db.cards.update(c.id, next);
  set({ phase: 'shown', mark, right: right + (mark === 'yes' ? 1 : 0), days: next.done ? null : Math.round((next.due - dayFrom(Date.now(), 0)) / 864e5) });
  useTalk.setState({ problem: null });
  if (mark === 'yes') void sound('saved');
  // After "Show me" the line has just been read out, so it isn't repeated.
  if (seen) { if (!(await say(t(mark === 'yes' ? 'rev.right' : 'rev.backTomorrow')))) return; }
  else {
    if (!(await say(t(mark === 'yes' ? 'rev.right' : mark === 'partly' ? 'rev.part' : 'rev.wrong')))) return;
    if (mark !== 'yes' && !(await say(c.passage, c.lang as Lang))) return;
  }
  if (handsFree() && live(n)) await nextCard();
}
export async function nextCard() { set({ i: get().i + 1 }); await askCard(); }
async function finish(n: number) {
  set({ phase: 'done' });
  await say(`${t('rev.doneTitle')}. ${t('rev.doneBody', { n: get().right })}`);
  if (handsFree() && live(n)) go({ at: 'library' });
}
