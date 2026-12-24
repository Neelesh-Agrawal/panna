// Makes the menus for the nine other languages with Sarvam Translate, one file per language:
//   npm run strings            every language that has no file yet
//   npm run strings -- ta te   only these, replacing what is there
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
const asked = process.argv.slice(2);
const langs = asked.length ? all.filter((l) => asked.includes(l.slice(0, 2))) : all.filter((l) => !existsSync(`${dir}/${l.slice(0, 2)}.ts`));

// Blanks such as {title} become numbers in brackets while translating, then are put back.
const hide = (s) => { const names = []; return [s.replace(/\{(\w+)\}/g, (m) => `[${names.push(m)}]`), names]; };
async function one(text, lang) {
  const [input, names] = hide(text);
  for (let i = 0; ; i++) {
    try {
      const r = await client.text.translate({ input, source_language_code: 'en-IN', target_language_code: lang, model: 'sarvam-translate:v1', mode: 'formal' });
      let out = r.translated_text.trim();
      names.forEach((m, k) => { out = out.replace(`[${k + 1}]`, m); });
      return names.every((m) => out.includes(m)) ? out : null; // a lost blank falls back to English
    } catch (e) {
      if (i >= 3 || (e.statusCode && e.statusCode < 500 && e.statusCode !== 429)) throw e;
      await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
    }
  }
}
for (const lang of langs) {
  const keys = Object.keys(en).filter((k) => !k.startsWith('gal.')), out = {};
  let next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => { while (next < keys.length) { const k = keys[next++]; const v = await one(en[k], lang); if (v) out[k] = v; } }));
  const lines = keys.filter((k) => out[k]).map((k) => `  ${JSON.stringify(k)}: ${JSON.stringify(out[k])},`);
  writeFileSync(`${dir}/${lang.slice(0, 2)}.ts`, `// Machine-translated by Sarvam Translate (scripts/translate-strings.mjs). Review needed by a native speaker.\nexport const strings = {\n${lines.join('\n')}\n};\n`);
  console.log(lang, `${lines.length} of ${keys.length}`);
}
