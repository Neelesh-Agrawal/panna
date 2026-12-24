import { LANGS, isLang, type Lang } from '../../server/langs';
export { LANGS, isLang, type Lang };

/** Each language in its own script, for the language list. */
export const LANG_SELF: Record<Lang, string> = {
  'hi-IN': 'हिन्दी', 'en-IN': 'English', 'bn-IN': 'বাংলা', 'gu-IN': 'ગુજરાતી', 'kn-IN': 'ಕನ್ನಡ', 'ml-IN': 'മലയാളം',
  'mr-IN': 'मराठी', 'od-IN': 'ଓଡ଼ିଆ', 'pa-IN': 'ਪੰਜਾਬੀ', 'ta-IN': 'தமிழ்', 'te-IN': 'తెలుగు',
};

const SCRIPTS: [RegExp, Lang][] = [
  [/[\u0900-\u0963\u0966-\u097F]/g, 'hi-IN'], [/[\u0980-\u09FF]/g, 'bn-IN'], [/[\u0A00-\u0A7F]/g, 'pa-IN'], [/[\u0A80-\u0AFF]/g, 'gu-IN'],
  [/[\u0B00-\u0B7F]/g, 'od-IN'], [/[\u0B80-\u0BFF]/g, 'ta-IN'], [/[\u0C00-\u0C7F]/g, 'te-IN'], [/[\u0C80-\u0CFF]/g, 'kn-IN'],
  [/[\u0D00-\u0D7F]/g, 'ml-IN'], [/[A-Za-z]/g, 'en-IN'],
];

/** Everyday Marathi words that Hindi does not use; the two share a script. */
const MARATHI = /(?:^|\s)(?:आहे|आहेत|आणि|होते|होता|होती|नाही|म्हणून|म्हणाला|म्हणाली|मी|तो|त्या|त्याने|तिने|काय|झाले|झाला|केले)(?=[\s।.,?!]|$)/g;

export function detectLang(text: string): Lang {
  const s = text.slice(0, 6000);
  let best: Lang = 'en-IN', most = 0;
  for (const [re, lang] of SCRIPTS) {
    const n = s.match(re)?.length ?? 0;
    if (n > most) { most = n; best = lang; }
  }
  if (best === 'hi-IN') {
    const words = s.split(/\s+/).length;
    if ((s.match(MARATHI)?.length ?? 0) / words > 0.04) return 'mr-IN';
  }
  return best;
}
