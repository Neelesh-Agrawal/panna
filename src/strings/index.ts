import type { Lang } from '../books/lang';
import { en, type Key } from './en';
import { hi } from './hi';
export type { Key };

/** Files made by `npm run strings` (Sarvam Translate) are picked up here once they exist. */
const made = import.meta.glob<{ strings: Partial<Record<Key, string>> }>('./generated/*.ts', { eager: true });
const generated = new Map(Object.entries(made).map(([path, m]) => [path.slice(-5, -3), m.strings]));

export const hasMenus = (lang: Lang) => lang === 'en-IN' || lang === 'hi-IN' || generated.has(lang.slice(0, 2));

export type Params = Record<string, string | number>;
export function translate(lang: Lang, key: Key, params?: Params): string {
  const s = (lang === 'hi-IN' ? hi[key] : lang === 'en-IN' ? en[key] : generated.get(lang.slice(0, 2))?.[key]) ?? en[key];
  return params ? s.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m)) : s;
}
/** The language a menu string will really appear in, so it is spoken with a matching voice. */
export const menuLang = (lang: Lang): Lang => (hasMenus(lang) ? lang : 'en-IN');
