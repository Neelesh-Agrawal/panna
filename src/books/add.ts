import { db, uid, type Book, type ChapterRow } from '../db/db';
import { appLang, t, useApp } from '../app/store';
import { ApiError, scanPages, type ScanPage } from '../engine/api';
import { SAMPLES } from '../samples';
import { buildChapters, toChapter, type Block, type Chapter } from './chapters';
import { ImportError, type Progress } from './errors';
import { detectLang, type Lang } from './lang';
import { toBlocks } from './scanned';

const MAX = 200 * 1024 * 1024;
export interface Steps {
  progress: Progress;
  /** The pages are pictures: which language are they in? Null means the reader changed their mind. */
  askScan: (pages: number) => Promise<Lang | null>;
  signal: AbortSignal;
}

async function store(o: { title: string; author?: string; lang: Lang; source: Book['source']; chapters: Chapter[]; oneChapter?: boolean }): Promise<Book> {
  const profileId = useApp.getState().profile!.id;
  const id = uid(), now = Date.now();
  const book: Book = {
    id, profileId, title: o.title, author: o.author, lang: o.lang, source: o.source, oneChapter: o.oneChapter, place: { ch: 0, s: 0 }, addedAt: now, openedAt: now,
    chapters: o.chapters.map((c) => ({ title: c.title, count: c.sentences.length, chars: c.sentences.reduce((n, s) => n + s.t.length, 0) })),
    cloth: [...o.title].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7) % 6,
  };
  const rows: ChapterRow[] = o.chapters.map((c, idx) => ({ id: `${id}:${idx}`, bookId: id, idx, title: c.title, sentences: c.sentences }));
  await db.transaction('rw', db.books, db.chapters, async () => { await db.books.add(book); await db.chapters.bulkAdd(rows); });
  void navigator.storage?.persist?.();
  return book;
}

export async function addFile(file: File, steps: Steps): Promise<Book> {
  if (file.size > MAX) throw new ImportError('fileBig');
  const head = new Uint8Array(await file.slice(0, 1024).arrayBuffer());
  const start = String.fromCharCode(...head);
  const pdf = start.includes('%PDF-'), zip = start.startsWith('PK\u0003\u0004');
  if (!pdf && !zip) throw new ImportError(/\.(pdf|epub)$/i.test(file.name) ? 'fileBroken' : /\.(aax|aaxc|azw3?|kfx|mobi|acsm)$/i.test(file.name) ? 'epubLocked' : 'fileType');
  if (zip && !/\.epub$/i.test(file.name) && !start.includes('application/epub+zip')) throw new ImportError('fileType');
  const name = file.name.replace(/\.\w+$/, '').replace(/[_]+/g, ' ').trim();
  const data = await file.arrayBuffer();
  steps.signal.throwIfAborted();

  let blocks: Block[], trusted = false, title = '', author: string | undefined;
  if (pdf) {
    const { readPdf, pagePicture } = await import('./pdf');
    const r = await readPdf(data, steps.progress, steps.signal);
    title = /^(untitled|microsoft word|document\d*|about:blank)/i.test(r.title) || r.title.length < 2 ? '' : r.title;
    author = r.author;
    ({ blocks, trusted } = r);
    if (r.scanned) {
      const lang = await steps.askScan(r.pages);
      if (!lang) throw new DOMException('Cancelled', 'AbortError');
      blocks = toBlocks(await readPictures(r.pages, (n) => pagePicture(r.doc, n), lang, steps));
    }
    void r.doc.loadingTask.destroy();
  } else {
    const { readEpub } = await import('./epub');
    ({ blocks, trusted, title, author } = await readEpub(data, steps.signal));
  }
  title ||= name || t('lib.new');
  // When the book lists its own chapters, only those headings count.
  const { chapters, found } = trusted ? bySource(blocks) : buildChapters(blocks, title);
  if (!chapters.length) throw new ImportError(pdf ? 'noText' : 'fileBroken');
  steps.signal.throwIfAborted();
  const sample = chapters.flatMap((c) => c.sentences.slice(0, 20)).map((s) => s.t).join(' ');
  return store({ title, author, lang: detectLang(sample), source: pdf ? 'pdf' : 'epub', chapters, oneChapter: !found });
}

function bySource(blocks: Block[]): { chapters: Chapter[]; found: boolean } {
  const out: { title: string; paras: string[] }[] = [];
  for (const b of blocks) {
    if (b.heading) out.push({ title: b.text, paras: [] });
    else { if (!out.length) out.push({ title: '', paras: [] }); out.at(-1)!.paras.push(b.text); }
  }
  return { chapters: out.map((c) => toChapter(c.title, c.paras)).filter((c) => c.sentences.length), found: true };
}

/** Sends page pictures in batches that fit a Vercel request (about 4.5 MB) and Document AI's 10 files a job. */
async function readPictures(total: number, picture: (n: number) => Promise<Blob>, lang: Lang, steps: Steps): Promise<ScanPage[]> {
  const out: ScanPage[] = [];
  steps.progress(0, total);
  let batch: Blob[] = [], size = 0;
  const send = async () => {
    if (!batch.length) return;
    try {
      out.push(...(await scanPages(batch, lang, steps.signal)));
    } catch (e) {
      if (e instanceof ApiError) throw new ImportError(e.code === 'offline' ? 'offline' : e.code === 'bad' ? 'scanFailed' : e.code === 'busy' || e.code === 'limit' ? 'busy' : 'noKey');
      throw e;
    }
    steps.progress(out.length, total);
    batch = []; size = 0;
  };
  for (let n = 1; n <= total; n++) {
    steps.signal.throwIfAborted();
    const p = await picture(n);
    if (batch.length === 10 || size + p.size > 3_600_000) await send();
    batch.push(p); size += p.size;
  }
  await send();
  return out;
}

export async function addSample(which: 'en' | 'hi'): Promise<string> {
  const s = SAMPLES[which];
  const mine = await db.books.where('profileId').equals(useApp.getState().profile!.id).toArray();
  const have = mine.find((b) => b.source === 'sample' && b.title === s.title);
  if (have) return have.id;
  return (await store({ ...s, source: 'sample', chapters: s.chapters.map((c) => toChapter(c.title, c.paras)) })).id;
}

/** Each scanned page becomes the next chapter of one "Scanned pages" book. Returns the book and the page to open. */
export async function addScannedPage(page: ScanPage, lang: Lang | null): Promise<{ id: string; ch: number } | null> {
  const profileId = useApp.getState().profile!.id;
  const blocks = toBlocks([page]);
  const text = blocks.map((b) => b.text).join(' ');
  if (!text) return null;
  const heading = blocks[0].heading ? blocks[0].text : '';
  const mine = await db.books.where('profileId').equals(profileId).toArray();
  const have = mine.find((b) => b.source === 'scan');
  const n = (have?.chapters.length ?? 0) + 1;
  const chapter = toChapter(`${t('scan.pageN', { n })}${heading && heading.length < 80 ? `: ${heading}` : ''}`, blocks.slice(heading ? 1 : 0).map((b) => b.text));
  if (!chapter.sentences.length) chapter.sentences = toChapter('', [text]).sentences;
  if (!chapter.sentences.length) return null;
  if (!have) return { id: (await store({ title: t('scan.book'), lang: lang ?? detectLang(text) ?? appLang(), source: 'scan', chapters: [chapter] })).id, ch: 0 };
  const ch = have.chapters.length;
  await db.transaction('rw', db.books, db.chapters, async () => {
    await db.chapters.add({ id: `${have.id}:${ch}`, bookId: have.id, idx: ch, title: chapter.title, sentences: chapter.sentences });
    await db.books.update(have.id, {
      chapters: [...have.chapters, { title: chapter.title, count: chapter.sentences.length, chars: text.length }],
      place: { ch, s: 0 }, openedAt: Date.now(), finished: false, lang: detectLang(text),
    });
  });
  return { id: have.id, ch };
}
