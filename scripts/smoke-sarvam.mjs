// One small live call to each Sarvam service, through Panna's own server code: npm run smoke
// Costs well under ₹5 in credits. Needs SARVAM_API_KEY in .env.
import { existsSync, readFileSync } from 'node:fs';
import { loadEnv, runnerImport } from 'vite';

process.env.SARVAM_API_KEY ||= loadEnv('development', process.cwd(), '').SARVAM_API_KEY ?? '';
if (!process.env.SARVAM_API_KEY) { console.error('Put SARVAM_API_KEY in .env first.'); process.exit(1); }
delete process.env.MOCK_SARVAM;
const load = async (name) => (await runnerImport(`./api/${name}.ts`)).module;
const [tts, stt, ask, think, decide, translate, scan] = await Promise.all(['tts', 'stt', 'ask', 'think', 'decide', 'translate', 'scan'].map(load));
const post = (fn, body) => fn.POST(new Request('http://localhost/api', { method: 'POST', body: body instanceof FormData ? body : JSON.stringify(body) }));
const read = async (r) => { if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return r.json(); };
let bad = 0;
const check = async (name, f) => { const at = Date.now(); try { { const r = await f(); console.log('ok  ', name.padEnd(28), r, `(${Date.now() - at} ms)`); }; } catch (e) { bad++; console.log('FAIL', name, e.message); } };

const lamp = ['Meera found a brass lamp in the old trunk.', 'It had belonged to her grandmother.', 'Her brother wanted to sell it.', 'She polished it and put it by the window.'];
let voice;
await check('voice in Hindi (Bulbul)', async () => { const r = await post(tts, { text: 'इसे सहेज लो', lang: 'hi-IN', speaker: 'roopa_hi_narration' }); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); voice = await r.blob(); return `${voice.size} bytes`; });
await Promise.all([
  check('voice in English (Bulbul)', async () => { const r = await post(tts, { text: lamp[0], lang: 'en-IN', speaker: 'shubh_en_audiobook' }); if (!r.ok) throw new Error(`${r.status} ${await r.text()}`); return `${(await r.blob()).size} bytes`; }),
  check('hears it back (Saaras)', async () => { if (!voice) throw new Error('needs the Hindi voice'); const f = new FormData(); f.set('file', voice, 'voice.mp3'); f.set('keyterms', '[]'); return JSON.stringify(await read(await post(stt, f))); }),
  check('understands (Prism)', async () => JSON.stringify(await read(await post(decide, { kind: 'intent', said: 'can you go over that bit one more time', title: 'The Brass Lamp' })))),
  check('judges points (Prism)', async () => JSON.stringify(await read(await post(decide, { kind: 'points', said: 'Meera ko ek purana lamp mila jo nani ka tha', points: ['Meera found a lamp', 'Her brother wanted to sell it'] })))),
  check('answers (105B)', async () => (await read(await post(ask, { kind: 'question', lang: 'hi-IN', said: 'यह लैंप किसका था?', title: 'The Brass Lamp', sentence: lamp[1], context: lamp.slice(0, 2).join(' '), profile: 'busy' }))).answer),
  check('finds key points (105B)', async () => (await read(await post(think, { kind: 'keypoints', sentences: lamp, lang: 'en-IN' }))).points.map((p) => p.point).join(' | ')),
  check('translates', async () => (await read(await post(translate, { text: lamp[0], from: 'en-IN', to: 'ta-IN' }))).text),
  ...(existsSync('shots/page.jpg') ? [check('reads a page (Vision)', async () => {
    const f = new FormData(); f.append('file', new Blob([readFileSync('shots/page.jpg')], { type: 'image/jpeg' }), 'page.jpg'); f.set('lang', 'en-IN');
    const { job } = await read(await post(scan, f));
    for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 1500)); const s = await read(await scan.GET(new Request(`http://localhost/api/scan?job=${job}`))); if (s.status === 'done') return s.pages[0].blocks.map((b) => b.text).join(' ').slice(0, 90); if (s.status === 'failed') throw new Error('the job failed'); }
    throw new Error('no answer in a minute');
  })] : []),
]);
process.exit(bad ? 1 : 0);
