import { roman, wordNumber } from './numbers';
import { splitSentences } from './sentences';

/** What every importer produces: a run of paragraphs, some of them headings. */
export interface Block { text: string; heading?: boolean }
export interface Sentence { id: string; t: string; p: number }
export interface Chapter { title: string; sentences: Sentence[] }

export const CHAPTER_WORDS =
  'chapter|lesson|unit|part|अध्याय|पाठ|इकाई|भाग|प्रकरण|धडा|অধ্যায়|অধ্যায়|পাঠ|પ્રકરણ|પાઠ|અધ્યાય|ಅಧ್ಯಾಯ|ಪಾಠ|അധ്യായം|അദ്ധ്യായം|പാഠം|ଅଧ୍ୟାୟ|ପାଠ|ਅਧਿਆਇ|ਪਾਠ|அத்தியாயம்|பாடம்|అధ్యాయం|పాఠం';
const HEAD = new RegExp(`^(?:${CHAPTER_WORDS})[\\s:.–—-]+([\\p{L}\\p{M}\\p{N}]+)`, 'iu');

/** "Chapter 6", "CHAPTER VI. The Lamp", "अध्याय ६" — but not "Part of the reason was…". */
export function isChapterHeading(line: string): boolean {
  const s = line.normalize('NFC').trim();
  if (s.length > 90) return false;
  const n = HEAD.exec(s)?.[1];
  if (!n || (wordNumber(n) === null && roman(n) === null)) return false;
  return !/[,;]$/.test(s) && s.split(/\s+/).length <= 14;
}

/** "Chapter 3" with nothing after it. */
export const isBareHeading = (line: string) => isChapterHeading(line) && line.normalize('NFC').trim().replace(HEAD, '').replace(/[\s.:–—-]+/g, '') === '';

/** Turns blocks into chapters. `found` is false when the book had no headings to go by. */
export function buildChapters(blocks: Block[], bookTitle: string): { chapters: Chapter[]; found: boolean } {
  const clean = blocks.map((b) => ({ ...b, text: b.text.replace(/\s+/g, ' ').trim() })).filter((b) => b.text);
  const numbered = clean.filter((b) => isChapterHeading(b.text)).length;
  // Numbered headings are the strongest sign. Without them, trust the headings the source marked.
  const starts = (b: Block) => (numbered >= 1 ? isChapterHeading(b.text) : !!b.heading && b.text.length < 120);
  const out: { title: string; paras: string[] }[] = [];
  for (let i = 0; i < clean.length; i++) {
    const b = clean[i];
    if (starts(b)) {
      const last = out.at(-1);
      let title = b.text;
      // "Chapter 3" alone on a line is usually followed by its name.
      const next = clean[i + 1];
      if (numbered && next && !starts(next) && isBareHeading(title) && (next.heading || (next.text.length < 70 && !/[.?!।,;:]$/.test(next.text)))) {
        title = `${title}: ${next.text}`;
        i++;
      }
      // A contents page lists headings with nothing under them; keep only the last of a run.
      if (last && !last.paras.length) out.pop();
      out.push({ title, paras: [] });
    } else {
      if (!out.length) out.push({ title: '', paras: [] });
      out.at(-1)!.paras.push(b.text);
    }
  }
  const kept = out.filter((c) => c.paras.length);
  const found = kept.some((c) => c.title);
  const chapters = kept.map((c) => toChapter(c.title || (found ? '' : bookTitle), c.paras)).filter((c) => c.sentences.length);
  return { chapters, found };
}

export function toChapter(title: string, paras: string[]): Chapter {
  const sentences: Sentence[] = [];
  paras.forEach((text, p) => splitSentences(text).forEach((t) => sentences.push({ id: `${p}.${sentences.length}`, t, p })));
  return { title, sentences };
}
