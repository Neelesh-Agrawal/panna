const ABBR = /(?:^|[\s("'“‘])(?:mr|mrs|ms|dr|prof|sr|jr|st|vs|etc|e\.g|i\.e|no|fig|vol|pp?|डॉ|प्रो|श्री|सं|पृ|[A-Z])\.$/i;
const LONGEST = 380;

/** Splits a paragraph into the units that are read, highlighted and saved. */
export function splitSentences(paragraph: string): string[] {
  const text = paragraph.replace(/\u00ad/g, '').replace(/\s+/g, ' ').trim();
  if (!text) return [];
  const out: string[] = [];
  let from = 0;
  const end = /[.?!।॥…]+["'”’)\]]*(?=\s|$)/g;
  for (let m = end.exec(text); m; m = end.exec(text)) {
    const at = m.index + m[0].length;
    const piece = text.slice(from, at);
    if (m[0] === '.' && ABBR.test(piece)) continue;
    const after = text.slice(at).trimStart();
    // "Stop!" she said. — a lowercase letter after the mark means the sentence goes on.
    if (/^[a-z]/.test(after)) continue;
    // A list number such as "3." belongs with the words after it.
    if (/^\s*\p{Nd}{1,3}\.$/u.test(piece) && after) continue;
    out.push(piece.trim());
    from = at;
  }
  const rest = text.slice(from).trim();
  if (rest) out.push(rest);
  return out.flatMap(cap).filter((s) => /[\p{L}\p{N}]/u.test(s));
}

/** Very long sentences are cut at a comma or a space so the first audio still arrives quickly. */
function cap(s: string): string[] {
  const out: string[] = [];
  let rest = s;
  while (rest.length > LONGEST) {
    const w = rest.slice(0, LONGEST);
    let at = Math.max(w.lastIndexOf('; '), w.lastIndexOf(', '), w.lastIndexOf(': '), w.lastIndexOf(' — '));
    if (at < LONGEST * 0.4) at = w.lastIndexOf(' ');
    if (at < 1) at = LONGEST - 1;
    out.push(rest.slice(0, at + 1).trim());
    rest = rest.slice(at + 1).trim();
  }
  if (rest) out.push(rest);
  return out;
}
