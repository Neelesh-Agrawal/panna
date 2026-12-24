const plain = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim();

/** A quote is shown only if the reader really said it, word for word. */
export function checkQuote(quote: string, said: string): string | null {
  const q = plain(quote);
  if (q.split(' ').length < 2) return null;
  if (!` ${plain(said)} `.includes(` ${q} `)) return null;
  return quote.trim().replace(/^["'“‘«]+|["'”’».,।]+$/g, '').trim();
}
