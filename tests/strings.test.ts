import { expect, it } from 'vitest';
import { en } from '../src/strings/en';
import { hi } from '../src/strings/hi';
import { STATES } from '../src/strings/states';

it('never says "no" in an English line, because the microphone hears Panna too', () => {
  expect(Object.entries(en).filter(([k, v]) => !k.startsWith('gal.') && /\bno\b/i.test(v)).map(([k]) => k)).toEqual([]);
});
it('keeps the same blanks in Hindi as in English', () => {
  const blanks = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
  expect(Object.keys(en).filter((k) => blanks(en[k as keyof typeof en]) !== blanks(hi[k as keyof typeof hi]))).toEqual([]);
});
it('has a title and a body for every state', () => {
  for (const id of Object.keys(STATES)) for (const p of ['t', 'b']) expect(en, id).toHaveProperty([`st.${id}.${p}`]);
});
it('stays away from words that make it sound like a chatbot', () => {
  expect(Object.values({ ...en, ...hi }).filter((v) => /\bAI\b|assistant|copilot|magic|✨|🤖/i.test(v))).toEqual([]);
});
