import type { ScanBlock, ScanPage } from '../engine/api';
import type { Block } from './chapters';
import type { StateId } from '../strings/states';

const FURNITURE = /header|footer|page.?num|image|figure|logo|stamp|signature|watermark/i;

/** Document AI returns Markdown and, for tables, HTML. The voice needs plain words. */
export function plain(s: string): string {
  return s.replace(/<\/(td|th)>/gi, ', ').replace(/<\/tr>/gi, '. ').replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '').replace(/^\s*[-*+]\s+/gm, '').replace(/[*_`]{1,3}/g, '').replace(/^\s*\|?[\s:|-]+\|?\s*$/gm, ' ').replace(/\s*\|\s*/g, ', ')
    .replace(/,\s*(?=[,.])/g, '').replace(/\s+/g, ' ').trim();
}

export function toBlocks(pages: ScanPage[]): Block[] {
  return pages.flatMap((p) => p.blocks.filter((b) => !FURNITURE.test(b.tag) || /figure.?caption/i.test(b.tag))
    .map((b) => ({ text: plain(b.text), heading: /title|heading|headline/i.test(b.tag) || /^\s{0,3}#{1,3}\s/.test(b.text) }))
    .filter((b) => b.text));
}

/** What to fix before trying again, judged from where the words sit in the photo. Null when the page looks whole. */
export function pageProblem(page: ScanPage | undefined): StateId | null {
  const words = (page?.blocks ?? []).filter((b) => plain(b.text));
  if (words.reduce((n, b) => n + plain(b.text).length, 0) < 40) return 'noText';
  const touching = (f: (b: NonNullable<ScanBlock['box']>) => boolean) => words.filter((b) => b.box && f(b.box) && !/page.?num/i.test(b.tag)).length;
  const sides: [StateId, number][] = [
    ['cutBottom', touching((b) => b[3] > 0.99)], ['cutTop', touching((b) => b[1] < 0.01)],
    ['cutLeft', touching((b) => b[0] < 0.008)], ['cutRight', touching((b) => b[2] > 0.992)],
  ];
  const worst = sides.sort((a, b) => b[1] - a[1])[0];
  return worst[1] > 0 ? worst[0] : null;
}
