// Makes the menus for the nine other languages with Sarvam Translate, one file per language:
//   npm run strings            every language that has no file yet
//   npm run strings -- ta te   only these, replacing what is there
//   npm run strings -- --missing   in every file, only the lines not translated yet (new menu text)
// Needs SARVAM_API_KEY in .env. The result is machine-translated: have a native speaker read it.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { loadEnv, runnerImport } from 'vite';

const key = process.env.SARVAM_API_KEY || loadEnv('development', process.cwd(), '').SARVAM_API_KEY;
if (!key) { console.error('Put SARVAM_API_KEY in .env first.'); process.exit(1); }
const { SarvamAIClient } = await import('sarvamai');
const client = new SarvamAIClient({ apiSubscriptionKey: key, timeoutInSeconds: 60 });
const { en } = (await runnerImport('./src/strings/en.ts')).module;

const all = ['bn-IN', 'gu-IN', 'kn-IN', 'ml-IN', 'mr-IN', 'od-IN', 'pa-IN', 'ta-IN', 'te-IN'];
const dir = 'src/strings/generated';
mkdirSync(dir, { recursive: true });
const missing = process.argv.includes('--missing');
const asked = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const langs = asked.length ? all.filter((l) => asked.includes(l.slice(0, 2))) : missing ? all : all.filter((l) => !existsSync(`${dir}/${l.slice(0, 2)}.ts`));

// Blanks such as {title} become numbers in brackets while translating, then are put back.
const hide = (s) => { const names = []; return [s.replace(/\{(\w+)\}/g, (m) => `[${names.push(m)}]`), names]; };
// The pay-as-you-go plan allows 60 translate requests a minute, so requests are spaced out,
// and several menu lines go in one request (one per line, numbered), split again afterwards.
let last = 0;
async function translate(input, lang) {
  for (let i = 0; ; i++) {
    const wait = last + 1100 - Date.now();
    last = Math.max(Date.now(), last + 1100);
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    try {
      const r = await client.text.translate({ input, source_language_code: 'en-IN', target_language_code: lang, model: 'sarvam-translate:v1', mode: 'formal' });
      return r.translated_text;
    } catch (e) {
      if (i >= 6 || (e.statusCode && e.statusCode < 500 && e.statusCode !== 429)) throw e;
      await new Promise((r) => setTimeout(r, 5000 * (i + 1)));
    }
  }
}
const restore = (out, names) => { names.forEach((m, k) => { out = out.replace(`[${k + 1}]`, m); }); return names.every((m) => out.includes(m)) ? out.trim() : null; };
async function one(text, lang) {
  const [input, names] = hide(text);
  return restore(await translate(input, lang), names); // a lost blank falls back to English
}
async function batch(keys, lang, out) {
  const parts = keys.map((k) => hide(en[k]));
  const text = await translate(parts.map(([s], i) => `${i + 1}. ${s.replace(/\s*\n\s*/g, ' ')}`).join('\n'), lang);
  const got = new Map();
  for (const line of text.split('\n')) { const m = line.match(/^\s*([0-9০-৯૦-૯೦-೯൦-൯०-९୦-୯੦-੯௦-௯౦-౯]+)\s*[.)।]\s*(.+)$/); if (m) got.set(Number([...m[1]].map((c) => c.charCodeAt(0) < 128 ? c : String(c.charCodeAt(0) & 15)).join('')), m[2]); }
  const missed = [];
  keys.forEach((k, i) => { const v = got.has(i + 1) ? restore(got.get(i + 1), parts[i][1]) : null; if (v) out[k] = v; else missed.push(k); });
  for (const k of missed) { const v = await one(en[k], lang); if (v) out[k] = v; } // lines that came back out of shape go one at a time
}
for (const lang of langs) {
  // The voice passages stay in the language they are labelled with.
  const keys = Object.keys(en).filter((k) => !k.startsWith('gal.') && !k.startsWith('vo.passage.'));
  const file = `${dir}/${lang.slice(0, 2)}.ts`;
  const out = missing && existsSync(file) ? { ...(await runnerImport(`./${file}`)).module.strings } : {};
  const todo = keys.filter((k) => !out[k]);
  const groups = [[]];
  for (const k of todo) { const g = groups.at(-1); if (g.length && (g.length >= 12 || g.reduce((a, x) => a + en[x].length, 0) + en[k].length > 700)) groups.push([k]); else g.push(k); }
  for (const g of groups) if (g.length) await batch(g, lang, out);
  const lines = keys.filter((k) => out[k]).map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(out[k])},`);
  writeFileSync(`${dir}/${lang.slice(0, 2)}.ts`, `// Machine-translated by Sarvam Translate (scripts/translate-strings.mjs). Review needed by a native speaker.\nexport const strings = {\n${lines.join('\n')}\n};\n`);
  console.log(lang, `${lines.length} of ${keys.length}`);
}
