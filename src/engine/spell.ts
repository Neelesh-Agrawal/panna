import { detectLang, type Lang } from '../books/lang';
import { appLang, t } from '../app/store';
import { ask } from './api';
import { usePlayer } from './player';
import { live, say, begin } from './talk';
import { useApp } from '../app/store';

/** Letters as people count them: "B", "e"… in English, whole aksharas such as "क्षा" in Indian scripts. */
export function letters(word: string): string[] {
  const w = word.normalize('NFC').replace(/[^\p{L}\p{M}]/gu, '');
  return [...new Intl.Segmenter('hi', { granularity: 'grapheme' }).segment(w)].map((s) => s.segment);
}
/** B-E-A, U-T-I, F-U-L */
export function groups(word: string): string[][] {
  const l = letters(word), out: string[][] = [];
  for (let i = 0; i < l.length; i += 3) out.push(l.slice(i, i + 3));
  if (out.length > 1 && out.at(-1)!.length === 1) out.at(-2)!.push(...out.pop()!);
  return out;
}
export const spoken = (g: string[]) => `${g.map((c) => c.toUpperCase()).join(', ')}.`;

/** The word, its letters in small groups, the word again, and a simple meaning. */
export async function spellOut(word: string, lang: Lang, withMeaning = true): Promise<void> {
  const own = detectLang(word);
  if (!(await say(word, own))) return;
  for (const g of groups(word)) if (!(await say(spoken(g), own))) return;
  if (!(await say(word, own)) || !withMeaning) return;
  const { book: b, list, s } = usePlayer.getState();
  // A child hears the meaning in Hindi, as the plan asks, unless Panna speaks another Indian language with them.
  const kind = useApp.getState().profile?.kind ?? 'busy';
  const to: Lang = kind === 'child' ? (appLang() === 'en-IN' ? 'hi-IN' : appLang()) : lang;
  try {
    const r = await ask({ kind: 'meaning', lang: to, said: word, title: b?.title ?? '', sentence: list[s]?.t ?? '', context: list[s]?.t ?? '', profile: kind });
    await say(r.answer, detectLang(r.answer));
  } catch { /* the spelling was the point; a missing meaning is not worth an alarm */ }
}
export async function spellNow(word: string) { const n = begin(); await spellOut(word, appLang(), false); return live(n); }
export const praise = () => say(t('sp.right'));

/** Longer and rarer words first, from this chapter. */
export function practiceWords(text: string, max = 12): string[] {
  const seen = new Map<string, number>();
  for (const w of text.normalize('NFC').match(/[\p{L}\p{M}]+/gu) ?? []) {
    const k = w.toLowerCase(), n = letters(k).length;
    const long = /[a-z]/.test(k) ? n >= 6 && n <= 12 : n >= 3 && n <= 6;
    if (long && !/^\p{Lu}/u.test(w)) seen.set(k, (seen.get(k) ?? 0) + 1);
  }
  return [...seen].sort((a, b) => a[1] - b[1] || letters(b[0]).length - letters(a[0]).length).slice(0, max).map(([w]) => w);
}
