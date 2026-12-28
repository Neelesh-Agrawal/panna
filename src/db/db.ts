import Dexie, { type EntityTable, type Table } from 'dexie';
import type { Lang } from '../books/lang';
import type { Sentence } from '../books/chapters';
import type { ProfileKind, Settings } from '../profiles/presets';
import type { Schedule } from '../memory/leitner';

export interface Profile { id: string; kind: ProfileKind; name: string; settings: Settings; createdAt: number; heard: Record<string, number> }
export interface Place { ch: number; s: number }
export interface Book {
  id: string; profileId: string; title: string; author?: string; lang: Lang; source: 'pdf' | 'epub' | 'scan' | 'sample';
  chapters: { title: string; count: number; chars: number }[]; place: Place; addedAt: number; openedAt: number; finished?: boolean; oneChapter?: boolean; cloth: number;
}
export interface ChapterRow { id: string; bookId: string; idx: number; title: string; sentences: Sentence[] }
/** A saved line. `note` is the reader's own thought about it, spoken and made into clean text by Sarvam Dictate. */
export interface Saved { id: string; profileId: string; bookId: string; ch: number; s: number; sid: string; text: string; translation?: string; lang: Lang; at: number; note?: string; noteRaw?: string; noteAt?: number }
export interface Card extends Schedule { id: string; profileId: string; bookId: string; question: string; passage: string; lang: Lang; at: number }
export interface Note { id: string; profileId: string; bookId: string; ch: number; s: number; asked: string; answer: string; lang: Lang; at: number }
export interface Clip { key: string; blob: Blob; at: number; size: number }
export interface Points { key: string; points: { point: string; sentence: number }[] }
export interface Day { key: string; profileId: string; day: string; seconds: number }
/** A loved one's voice, recorded with their consent. It stays on this device and goes to Sarvam only with each sentence to read. */
export interface LovedVoice { id: string; profileId: string; name: string; wav: Blob; seconds: number; consentAt: number; createdAt: number }

export const db = new Dexie('panna') as Dexie & {
  profiles: EntityTable<Profile, 'id'>; books: EntityTable<Book, 'id'>; chapters: EntityTable<ChapterRow, 'id'>; saved: EntityTable<Saved, 'id'>;
  cards: EntityTable<Card, 'id'>; notes: EntityTable<Note, 'id'>; clips: EntityTable<Clip, 'key'>; points: EntityTable<Points, 'key'>;
  translations: Table<{ key: string; text: string }, string>; days: EntityTable<Day, 'key'>; voices: EntityTable<LovedVoice, 'id'>;
};
db.version(1).stores({
  profiles: 'id', books: 'id, profileId', chapters: 'id, bookId', saved: 'id, profileId, bookId, at', cards: 'id, profileId, bookId, due',
  notes: 'id, bookId', clips: 'key, at', points: 'key', translations: 'key', days: 'key, profileId',
});
db.version(2).stores({ voices: 'id, profileId' });

export const uid = () => crypto.randomUUID();

export async function deleteBook(id: string) {
  await db.transaction('rw', [db.books, db.chapters, db.saved, db.cards, db.notes, db.points], async () => {
    await db.books.delete(id);
    await Promise.all([db.chapters, db.saved, db.cards, db.notes].map((t) => (t as Table).where('bookId').equals(id).delete()));
    await db.points.where('key').startsWith(`${id}:`).delete();
  });
}
/** Removes a loved one's voice and every sentence already read in it. */
export async function deleteVoice(id: string) {
  await db.voices.delete(id);
  await db.clips.where('key').startsWith(`own:${id}|`).delete();
}
export async function deleteProfile(id: string) {
  for (const b of await db.books.where('profileId').equals(id).primaryKeys()) await deleteBook(b);
  await db.days.where('profileId').equals(id).delete();
  for (const v of await db.voices.where('profileId').equals(id).primaryKeys()) await deleteVoice(v);
  await db.profiles.delete(id);
}

export const dayKey = (t = Date.now()) => { const d = new Date(t); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export async function addListening(profileId: string, seconds: number) {
  const day = dayKey(), key = `${profileId}:${day}`;
  await db.transaction('rw', db.days, async () => {
    const row = await db.days.get(key);
    await db.days.put({ key, profileId, day, seconds: (row?.seconds ?? 0) + seconds });
  });
}
export async function habit(profileId: string) {
  const rows = new Map((await db.days.where('profileId').equals(profileId).toArray()).map((d) => [d.day, d.seconds]));
  const minutes = Math.round((rows.get(dayKey()) ?? 0) / 60);
  let streak = 0;
  for (let i = 0; ; i++) {
    const d = new Date(); d.setDate(d.getDate() - i);
    if ((rows.get(dayKey(d.getTime())) ?? 0) >= 60) streak++;
    else if (i > 0) break; // today may still be ahead
  }
  return { minutes, streak };
}
