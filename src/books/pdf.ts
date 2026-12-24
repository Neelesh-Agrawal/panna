import type { PDFDocumentProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import type { Block } from './chapters';
import { isBareHeading, isChapterHeading } from './chapters';
import { ImportError, type Progress } from './errors';

export interface PdfText { title: string; author?: string; blocks: Block[]; trusted: boolean; scanned: boolean; pages: number; doc: PDFDocumentProxy }
interface Line { text: string; x: number; right: number; y: number; size: number }

export async function readPdf(data: ArrayBuffer, progress: Progress, signal: AbortSignal): Promise<PdfText> {
  const lib = await import('pdfjs-dist');
  lib.GlobalWorkerOptions.workerSrc = workerUrl;
  let doc: PDFDocumentProxy;
  try {
    doc = await lib.getDocument({ data, wasmUrl: '/pdfjs/wasm/', standardFontDataUrl: '/pdfjs/standard_fonts/' }).promise;
  } catch (e) {
    throw new ImportError((e as Error).name === 'PasswordException' ? 'pdfPassword' : 'fileBroken');
  }
  const info = (await doc.getMetadata().catch(() => null))?.info as { Title?: string; Author?: string } | undefined;
  const pages: Line[][] = [];
  for (let n = 1; n <= doc.numPages; n++) {
    signal.throwIfAborted();
    const page = await doc.getPage(n);
    const { items } = await page.getTextContent();
    pages.push(toLines(items as never));
    page.cleanup();
    if (n % 5 === 0 || n === doc.numPages) progress(n, doc.numPages);
  }
  const raw = pages.flat().map((l) => l.text).join(' ');
  const scanned = raw.replace(/\s/g, '').length / doc.numPages < 40 || looksGarbled(raw);
  for (const l of pages.flat()) l.text = l.text.replace(/[\u0000-\u0008\u000E-\u001F\uFFFD]/g, '');
  const { blocks, trusted } = scanned ? { blocks: [], trusted: false } : await withOutline(doc, pages);
  return { title: info?.Title?.trim() ?? '', author: info?.Author?.trim() || undefined, blocks, trusted, scanned, pages: doc.numPages, doc };
}

/** Older Hindi PDFs use fonts that store Devanagari as Latin letters ("dk", "gS"). Their text is unreadable, so read the picture instead. */
export function looksGarbled(raw: string): boolean {
  // Some PDFs, among them those saved from Chrome, forget what their joined letters (ध्य, क्ष) stand for.
  const lost = raw.match(/[\u0000\uFFFD\uE000-\uF8FF]/g)?.length ?? 0;
  if (lost > 1 && lost / raw.length > 0.001 && /[\u0900-\u0D7F]/.test(raw)) return true;
  const words = raw.match(/[A-Za-z]+/g) ?? [];
  if (words.length < 120 || /[\u0900-\u0D7F]/.test(raw)) return false;
  const common = words.filter((w) => /^(the|of|and|to|a|in|is|was|it|that|for|on|with|as|de|la|der|und|et|el|en|il|che|que|le)$/i.test(w)).length;
  return common / words.length < 0.03;
}

function toLines(items: { str: string; transform: number[]; width: number; hasEOL: boolean }[]): Line[] {
  const lines: Line[] = [];
  let cur: Line | null = null;
  for (const it of items) {
    const [a, b, , , x, y] = it.transform;
    const size = Math.hypot(a, b) || 1;
    if (it.str.trim()) {
      if (cur && Math.abs(cur.y - y) < size * 0.5) {
        const gap = x - cur.right;
        cur.text += (gap > size * 0.15 && !/\s$/.test(cur.text) && !/^\s/.test(it.str) ? ' ' : '') + it.str;
        cur.right = Math.max(cur.right, x + it.width);
        cur.size = Math.max(cur.size, size);
      } else {
        cur = { text: it.str, x, right: x + it.width, y, size };
        lines.push(cur);
      }
    } else if (cur && it.str && Math.abs(cur.y - y) < size * 0.5) cur.text += ' ';
  }
  return lines.map((l) => ({ ...l, text: l.text.replace(/\s+/g, ' ').trim() })).filter((l) => l.text);
}

const middle = (n: number[]) => [...n].sort((a, b) => a - b)[Math.floor(n.length / 2)] ?? 0;
const key = (s: string) => s.toLowerCase().replace(/[\p{N}\s\p{P}]+/gu, '');

/** Joins lines into paragraphs, leaving out page numbers and the lines repeated at the top or bottom of pages. */
export function toBlocks(pages: Line[][]): { blocks: Block[]; startOf: number[] } {
  const all = pages.flat();
  const body = middle(all.map((l) => l.size));
  // By height on the page, because some PDFs draw the header after the text.
  const ends = new Map(pages.map((p) => [p, p.length ? [p.reduce((a, l) => (l.y > a.y ? l : a)), p.reduce((a, l) => (l.y < a.y ? l : a))] : []]));
  const edges = new Map<string, number>();
  for (const p of pages) for (const l of new Set(ends.get(p))) if (l) edges.set(key(l.text), (edges.get(key(l.text)) ?? 0) + 1);
  const furniture = (l: Line, p: Line[]) => ends.get(p)!.includes(l) && !isChapterHeading(l.text) &&
    (/^[\s\p{P}]*[\p{N}ivxlc]{1,5}[\s\p{P}]*$/iu.test(l.text) || (pages.length > 3 && (edges.get(key(l.text)) ?? 0) >= Math.max(3, pages.length * 0.3)));

  const blocks: Block[] = [], startOf: number[] = [];
  let para = '';
  const flush = () => { if (para.trim()) blocks.push({ text: para.trim() }); para = ''; };
  for (const page of pages) {
    const lines = page.filter((l) => !furniture(l, page));
    const left = Math.min(...lines.map((l) => l.x)), right = Math.max(...lines.map((l) => l.right));
    const gaps = lines.slice(1).map((l, i) => lines[i].y - l.y).filter((g) => g > 0);
    const usual = middle(gaps) || body * 1.4;
    // A paragraph may run on from the last page; otherwise this page starts a new one.
    if (/[.?!।॥:"”’]$/.test(para.trim())) flush();
    startOf.push(blocks.length);
    lines.forEach((l, i) => {
      const before = lines[i - 1];
      const heading = (l.size > body * 1.18 && l.text.length < 120) || isChapterHeading(l.text);
      if (heading) {
        const last = blocks.at(-1);
        const sameHead = !para && last?.heading && before && !isChapterHeading(l.text) && !isBareHeading(last.text) && Math.abs(before.size - l.size) < 0.6 && before.y - l.y < l.size * 1.8;
        flush();
        if (sameHead) last.text += ` ${l.text}`; else blocks.push({ text: l.text, heading: true });
        return;
      }
      if (before && para) {
        const gap = before.y - l.y;
        const ended = /[.?!।॥:"”’)]$/.test(before.text);
        if (gap > usual * 1.45 || gap < 0 || (ended && (l.x > left + body * 0.9 || before.right < right - (right - left) * 0.12))) flush();
      }
      if (/[A-Za-z]-$/.test(para) && /^[a-z]/.test(l.text)) para = para.slice(0, -1) + l.text;
      else para += (para ? ' ' : '') + l.text;
    });
  }
  flush();
  return { blocks, startOf };
}

/** If the PDF has its own table of contents, its entries are the chapters. */
async function withOutline(doc: PDFDocumentProxy, pages: Line[][]): Promise<{ blocks: Block[]; trusted: boolean }> {
  const { blocks, startOf } = toBlocks(pages);
  const outline = await doc.getOutline().catch(() => null);
  let top = outline ?? [];
  if (top.length === 1 && top[0].items?.length > 1) top = top[0].items;
  const spots: { page: number; title: string }[] = [];
  for (const o of top) {
    try {
      const dest = typeof o.dest === 'string' ? await doc.getDestination(o.dest) : o.dest;
      if (dest?.[0]) spots.push({ page: typeof dest[0] === 'number' ? dest[0] : await doc.getPageIndex(dest[0]), title: o.title.trim() });
    } catch { /* a broken entry; the others may be fine */ }
  }
  if (spots.length < 2) return { blocks, trusted: false };
  const marks = new Map<number, string>();
  for (const s of spots) {
    const from = startOf[s.page] ?? 0, to = startOf[s.page + 1] ?? blocks.length;
    let at = blocks.findIndex((b, i) => i >= from && i < Math.max(to, from + 1) && b.text.length < 160 && key(b.text) && (key(b.text).includes(key(s.title)) || key(s.title).includes(key(b.text))));
    if (at < 0) at = from;
    if (!marks.has(at)) marks.set(at, s.title);
  }
  const out: Block[] = [];
  blocks.forEach((b, i) => {
    const title = marks.get(i);
    if (title === undefined) return out.push({ text: b.text });
    out.push({ text: title, heading: true });
    if (!(b.text.length < 160 && (key(b.text).includes(key(title)) || key(title).includes(key(b.text))))) out.push({ text: b.text });
  });
  return { blocks: out, trusted: true };
}

export async function pagePicture(doc: PDFDocumentProxy, n: number, wide = 1500): Promise<Blob> {
  const page = await doc.getPage(n);
  const base = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: wide / Math.max(base.width, 1) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width); canvas.height = Math.ceil(viewport.height);
  await page.render({ canvas, viewport }).promise;
  page.cleanup();
  return new Promise((ok, bad) => canvas.toBlob((b) => (b ? ok(b) : bad(new ImportError('fileBroken'))), 'image/jpeg', 0.8));
}
