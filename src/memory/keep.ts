import { db, type Card, type Saved } from '../db/db';
import type { Lang } from '../books/lang';
import { announce, t, toast } from '../app/store';
import { think } from '../engine/api';
import { usePlayer } from '../engine/player';
import { sound } from '../engine/sounds';
import { dayFrom } from './leitner';

/** Saves the current sentence, or the last two when one had only just ended. Returns null if it was already saved. */
export async function saveHere(withPrevious = false): Promise<Saved | null> {
  const { book, ch, s, list, words, into } = usePlayer.getState();
  if (!book || !list[s]) return null;
  const from = withPrevious && s > 0 && list[s - 1].p === list[s].p ? s - 1 : s;
  const part = list.slice(from, s + 1);
  const id = `${book.id}:${ch}:${part[0].id}`;
  const already = await db.saved.get(id);
  if (already) return already;
  const translated = part.map((x) => words[x.id]).filter(Boolean);
  const row: Saved = {
    id, profileId: book.profileId, bookId: book.id, ch, s: from, sid: part.at(-1)!.id, text: part.map((x) => x.t).join(' '), lang: book.lang, at: Date.now(),
    ...(into && translated.length === part.length ? { translation: translated.join(' ') } : {}),
  };
  await db.saved.put(row);
  void sound('saved');
  toast('saved', { undo: () => void unsave(row), quiet: true });
  return row;
}
export async function unsave(row: Saved) {
  await db.saved.delete(row.id);
  await db.cards.delete(`c:${row.id}`);
}

/** Makes a card straight away with a plain question, then swaps in a better one when it arrives. */
export async function rememberThis(row: Saved): Promise<Card> {
  const have = await db.cards.get(`c:${row.id}`);
  if (have && !have.done) return have;
  const book = await db.books.get(row.bookId);
  const chapter = await db.chapters.get(`${row.bookId}:${row.ch}`);
  const card: Card = {
    id: `c:${row.id}`, profileId: row.profileId, bookId: row.bookId, passage: row.text, lang: row.lang, at: Date.now(), box: 0, due: dayFrom(Date.now(), 1), done: false,
    question: t('talk.cardFallback', { chapter: chapter?.title || book?.title || '' }),
  };
  await db.cards.put(card);
  const before = chapter?.sentences.slice(Math.max(0, row.s - 4), row.s).map((x) => x.t).join(' ') ?? '';
  void think.card(row.text, before, book?.title ?? '', row.lang).then(({ question }) => db.cards.update(card.id, { question })).catch(() => {});
  return card;
}
/** A point missed in a tell-back comes back tomorrow, with the book's own sentence as its answer. */
export async function cardForMissed(o: { profileId: string; bookId: string; ch: number; sid: string; point: string; passage: string; before: string; title: string; chapter: string; lang: Lang }) {
  const id = `m:${o.bookId}:${o.ch}:${o.sid}`;
  await db.cards.put({ id, profileId: o.profileId, bookId: o.bookId, passage: o.passage, lang: o.lang, at: Date.now(), box: 0, due: dayFrom(Date.now(), 1), done: false, question: t('talk.cardFallback', { chapter: o.chapter || o.title }) });
  void think.card(o.passage, o.before, o.title, o.lang).then(({ question }) => db.cards.update(id, { question })).catch(() => {});
}
export const remindToast = () => { toast('cardMade', { quiet: true }); announce(t('talk.remember')); };
