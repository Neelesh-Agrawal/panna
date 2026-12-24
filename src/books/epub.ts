import type { Block } from './chapters';
import { ImportError } from './errors';

export interface EpubText { title: string; author?: string; blocks: Block[]; trusted: boolean }

const FONT_LOCKS = ['http://www.idpf.org/2008/embedding', 'http://ns.adobe.com/pdf/enc#RC'];
const join = (dir: string, href: string) => {
  const out: string[] = [];
  for (const p of `${dir}${decodeURIComponent(href.split('#')[0])}`.split('/')) if (p === '..') out.pop(); else if (p !== '.') out.push(p);
  return out.join('/');
};
const dirOf = (path: string) => path.slice(0, path.lastIndexOf('/') + 1);
const tags = (n: Document | Element, name: string) => [...n.getElementsByTagNameNS('*', name)];

export async function readEpub(data: ArrayBuffer, signal: AbortSignal): Promise<EpubText> {
  const { default: JSZip } = await import('jszip');
  const zip = await JSZip.loadAsync(data).catch(() => { throw new ImportError('fileBroken'); });
  const read = async (path: string) => zip.file(path)?.async('text');
  const xml = async (path: string, type: DOMParserSupportedType = 'application/xml') => { const s = await read(path); return s ? new DOMParser().parseFromString(s, type) : null; };

  const locks = await xml('META-INF/encryption.xml');
  if (zip.file('META-INF/rights.xml') || (locks && tags(locks, 'EncryptedData').some((d) => !FONT_LOCKS.includes(tags(d, 'EncryptionMethod')[0]?.getAttribute('Algorithm') ?? '')))) throw new ImportError('epubLocked');

  const opfPath = tags((await xml('META-INF/container.xml')) ?? new Document(), 'rootfile')[0]?.getAttribute('full-path');
  const opf = opfPath ? await xml(opfPath) : null;
  if (!opf || !opfPath) throw new ImportError('fileBroken');
  const dir = dirOf(opfPath);
  const items = new Map(tags(opf, 'item').map((i) => [i.getAttribute('id') ?? '', { href: join(dir, i.getAttribute('href') ?? ''), type: i.getAttribute('media-type') ?? '', props: i.getAttribute('properties') ?? '' }]));
  const spine = tags(opf, 'itemref').filter((r) => r.getAttribute('linear') !== 'no').map((r) => items.get(r.getAttribute('idref') ?? '')).filter((x) => !!x);

  // The table of contents: EPUB 3 nav first, then the older NCX.
  const toc = new Map<string, string>();
  const nav = [...items.values()].find((i) => i.props.split(' ').includes('nav'));
  const add = (base: string, href: string | null | undefined, title: string | null | undefined) => {
    const name = title?.replace(/\s+/g, ' ').trim();
    if (!href || !name) return;
    const id = href.split('#')[1];
    const k = join(base, href) + (id ? `#${decodeURIComponent(id)}` : '');
    if (!toc.has(k)) toc.set(k, name);
  };
  if (nav) {
    const d = await xml(nav.href, 'application/xhtml+xml');
    const list = d && (tags(d, 'nav').find((n) => /toc/.test(n.getAttribute('epub:type') ?? n.getAttribute('role') ?? '')) ?? tags(d, 'nav')[0]);
    let lis = list ? [...(tags(list, 'ol')[0]?.children ?? [])] : [];
    if (lis.length === 1 && tags(lis[0], 'ol')[0]) lis = [...tags(lis[0], 'ol')[0].children];
    for (const li of lis) { const a = tags(li, 'a')[0]; add(dirOf(nav.href), a?.getAttribute('href'), a?.textContent); }
  }
  if (!toc.size) {
    const ncx = [...items.values()].find((i) => i.type === 'application/x-dtbncx+xml');
    const d = ncx && (await xml(ncx.href));
    if (d && ncx) {
      const map = tags(d, 'navMap')[0];
      let points = map ? [...map.children].filter((c) => c.localName === 'navPoint') : [];
      if (points.length === 1) { const inner = [...points[0].children].filter((c) => c.localName === 'navPoint'); if (inner.length) points = inner; }
      for (const p of points) add(dirOf(ncx.href), tags(p, 'content')[0]?.getAttribute('src'), tags(p, 'text')[0]?.textContent);
    }
  }

  const blocks: Block[] = [];
  const trusted = toc.size >= 2;
  for (const item of spine) {
    signal.throwIfAborted();
    const src = await read(item.href);
    if (!src) continue;
    let doc = new DOMParser().parseFromString(src, 'application/xhtml+xml');
    if (doc.querySelector('parsererror')) doc = new DOMParser().parseFromString(src, 'text/html');
    walk(doc.body ?? doc.documentElement, item.href, toc, trusted, blocks);
  }
  if (!blocks.length) throw new ImportError('fileBroken');
  return { title: tags(opf, 'title')[0]?.textContent?.trim() ?? '', author: tags(opf, 'creator')[0]?.textContent?.trim() || undefined, blocks, trusted };
}

const BLOCK = /^(p|div|section|article|main|header|h[1-6]|li|ul|ol|dl|dt|dd|blockquote|table|tr|td|th|figure|figcaption|body|aside|pre|hr)$/;
const SKIP = /^(script|style|nav|svg|math|img|audio|video|rt|rp|noscript)$/;
const same = (a: string, b: string) => a.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '') === b.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]/gu, '');

function walk(root: Element, path: string, toc: Map<string, string>, trusted: boolean, out: Block[]) {
  let run = '', named: string | undefined;
  const push = (text: string, heading: boolean) => {
    const s = text.replace(/\s+/g, ' ').trim();
    if (!s) return;
    // The page repeats the chapter's name under the entry from the contents; keep one of them.
    if (named && same(s, named)) { named = undefined; return; }
    if (!heading) named = undefined;
    out.push({ text: s, heading: heading && !trusted });
  };
  const flush = () => { push(run, false); run = ''; };
  const enter = (k: string) => { const title = trusted ? toc.get(k) : undefined; if (title) { flush(); out.push({ text: title, heading: true }); named = title; } };
  const visit = (n: Node) => {
    if (n.nodeType === 3) { run += n.textContent; return; }
    if (n.nodeType !== 1) return;
    const e = n as Element, tag = e.localName.toLowerCase();
    const id = e.getAttribute('id');
    if (id) enter(`${path}#${id}`);
    if (SKIP.test(tag) || e.getAttribute('epub:type') === 'pagebreak') return;
    if (tag === 'br') { run += ' '; return; }
    if (/^h[1-6]$/.test(tag)) { flush(); push(e.textContent ?? '', true); return; }
    const block = BLOCK.test(tag);
    if (block) flush();
    e.childNodes.forEach(visit);
    if (block) flush();
  };
  enter(path);
  visit(root);
  flush();
}
