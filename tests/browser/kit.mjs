// Shared by the browser checks. Runs the app with fixed replies (no credits) in the Chrome already on this computer.
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { chromium } from 'playwright-core';

export const OUT = resolve('shots');
export const VIEWPORTS = [[360, 800], [390, 844], [412, 915], [768, 1024], [1024, 768], [1280, 800], [1440, 900], [1920, 1080]];
mkdirSync(OUT, { recursive: true });

export async function serve(port) {
  const p = spawn(process.execPath, ['scripts/dev-mock.mjs'], { env: { ...process.env, PORT: String(port) }, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  await new Promise((ok, bad) => {
    const see = (d) => { log += d; if (/Local/.test(log)) ok(); };
    p.stdout.on('data', see); p.stderr.on('data', (d) => { log += d; });
    p.on('exit', () => bad(new Error(`The server stopped: ${log}`)));
    setTimeout(() => bad(new Error(`The server did not start: ${log}`)), 20_000).unref();
  });
  return { url: `http://localhost:${port}`, stop: () => p.kill() };
}

/** Files the checks need: a spoken recording for the microphone, a still page for the camera, and real books. */
export async function fixtures() {
  const wav = `${OUT}/voice.wav`, page = `${OUT}/page.jpg`, cam = `${OUT}/camera.mjpeg`;
  if (!existsSync(wav)) {
    // About a second of speech, then four seconds of silence. Chrome plays it round and round as the microphone.
    execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${OUT}\\say.wav'); $s.Speak('save this for me please'); $s.Dispose()`]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${OUT}/say.wav`, '-af', 'volume=1.5,apad=pad_dur=4', '-ar', '48000', '-ac', '1', wav]);
  }
  const b = await chromium.launch({ channel: 'chrome' });
  const p = await b.newPage({ viewport: { width: 1280, height: 960 } });
  const css = '<style>body{font:22px/1.7 Georgia,"Nirmala UI",serif;margin:70px 110px;color:#111;background:#fff}h1{break-before:page;font-size:36px;text-align:center}h1:first-child{break-before:auto}</style>';
  if (!existsSync(page) || !existsSync(cam)) {
    await p.setContent(`${css}<h1>Chapter 1</h1><p>${'Plants make their own food. They use sunlight, water and air to do it. '.repeat(8)}</p>`);
    await p.screenshot({ path: page, type: 'jpeg', quality: 90 });
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-loop', '1', '-i', page, '-t', '1', '-r', '10', '-pix_fmt', 'yuvj420p', '-c:v', 'mjpeg', '-q:v', '3', cam]);
  }
  const english = [['Chapter 1: The Empty Well', 'The well behind the school had been dry for three years. Dr. Rao said it would rain by Friday. "Will it?" asked Kabir. Nobody answered him. He looked down into the dark and heard only the wind.'], ['Chapter 2: Clouds', 'On Thursday the sky turned the colour of slate. The birds went quiet. Kabir ran home to bring in the washing, and the first drop fell on his hand. It was warm.'], ['Chapter 3: Water', 'By morning the well had a foot of water in it. The whole village came to look. Dr. Rao brought a rope and a bucket. Kabir drank first.']];
  const hi = [['अध्याय 1: सूखा कुआँ', 'स्कूल के पीछे वाला कुआँ तीन साल से सूखा था। डॉ. राव ने कहा कि शुक्रवार तक बारिश होगी। कबीर ने पूछा, क्या सच में? किसी ने जवाब नहीं दिया।'], ['अध्याय 2: बादल', 'गुरुवार को आसमान स्लेट जैसा हो गया। चिड़ियाँ चुप हो गईं। कबीर कपड़े उठाने घर भागा। पहली बूँद उसके हाथ पर गिरी।'], ['अध्याय 3: पानी', 'सुबह तक कुएँ में एक फुट पानी था। पूरा गाँव देखने आया। डॉ. राव रस्सी और बाल्टी लाए। सबसे पहले कबीर ने पानी पिया।']];
  const html = (c) => css + c.map(([t, x]) => `<h1>${t}</h1>${`<p>${x}</p>`.repeat(4)}`).join('');
  for (const [name, c] of [['well-en', english], ['well-hi', hi]]) if (!existsSync(`${OUT}/${name}.pdf`)) { await p.setContent(html(c)); await p.pdf({ path: `${OUT}/${name}.pdf`, format: 'A5', displayHeaderFooter: true, headerTemplate: '<span style="font-size:8px;margin:auto">The Well</span>', footerTemplate: '<span style="font-size:8px;margin:auto" class="pageNumber"></span>', margin: { top: '50px', bottom: '50px' } }); }
  await b.close();
  for (const [file, lang, title, en] of [['well.epub', 'en', 'The Dry Well', english], ['well-hi.epub', 'hi', 'सूखा कुआँ', hi]]) if (!existsSync(`${OUT}/${file}`)) {
    const { default: Zip } = await import('jszip');
    const z = new Zip();
    z.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
    z.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/book.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
    z.file('OEBPS/book.opf', `<?xml version="1.0"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${title}</dc:title><dc:creator>Test Author</dc:creator><dc:language>${lang}</dc:language></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${en.map((_, i) => `<item id="c${i}" href="c${i}.xhtml" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine>${en.map((_, i) => `<itemref idref="c${i}"/>`).join('')}</spine></package>`);
    z.file('OEBPS/nav.xhtml', `<html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><body><nav epub:type="toc"><ol>${en.map(([t], i) => `<li><a href="c${i}.xhtml">${t}</a></li>`).join('')}</ol></nav></body></html>`);
    en.forEach(([t, x], i) => z.file(`OEBPS/c${i}.xhtml`, `<html xmlns="http://www.w3.org/1999/xhtml"><body><h1>${t}</h1><p>${x.replace(/"/g, '&quot;')}</p></body></html>`));
    writeFileSync(`${OUT}/${file}`, await z.generateAsync({ type: 'nodebuffer' }));
  }
  writeFileSync(`${OUT}/not-a-book.pdf`, 'this is not a pdf');
  return { wav, page, cam };
}

/** A longer spoken passage for recording a voice to clone: about fourteen seconds of speech. */
export function longVoice() {
  const wav = `${OUT}/voice-long.wav`;
  if (!existsSync(wav)) {
    execFileSync('powershell', ['-NoProfile', '-Command', `Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; $s.SetOutputToWaveFile('${OUT}\\long.wav'); $s.Speak('Once upon a time, in a small village by the river, there lived a girl who loved stories. Every evening her grandmother lit a lamp and read to her, until the stars came out and the whole house was quiet.'); $s.Dispose()`]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', `${OUT}/long.wav`, '-af', 'volume=1.5,apad=pad_dur=3', '-ar', '48000', '-ac', '1', wav]);
  }
  return wav;
}
export const launch = (f) => chromium.launch({ channel: 'chrome', args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-audio-capture=${f.wav}`, `--use-file-for-fake-video-capture=${f.cam}`, '--mute-audio'] });

/** A fresh reader's device. `hears` is what speech to text will return, one line for each thing said. */
export async function device(browser, url, { hears = [], viewport = { width: 390, height: 844 }, scheme = 'light', mic = true, quick = true } = {}) {
  const ctx = await browser.newContext({ viewport, colorScheme: scheme, permissions: mic ? ['microphone', 'camera'] : [], locale: 'en-IN', reducedMotion: 'no-preference' });
  const page = await ctx.newPage();
  const log = { spoken: [], cloned: [], notes: 0, errors: [], heard: 0 };
  page.on('pageerror', (e) => log.errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/503|Failed to load resource/.test(m.text())) log.errors.push(m.text()); });
  await page.route('**/api/tts', async (r) => { const b = r.request().postDataJSON(); log.spoken.push(b.text); await r.fulfill({ contentType: 'audio/wav', body: tone(quick ? 0.35 : 1.2) }); });
  await page.route('**/api/clone', async (r) => { const body = r.request().postDataBuffer()?.toString('utf8') ?? ''; log.cloned.push(/name="text"\r\n\r\n([^\r]*)/.exec(body)?.[1] ?? '?'); await r.fulfill({ contentType: 'audio/wav', body: tone(quick ? 0.35 : 1.2) }); });
  await page.route('**/api/note', (r) => { log.notes++; return r.fulfill({ json: { text: 'This reminds me of my grandmother’s lamp.', transcript: 'um this reminds me of my my grandmother’s lamp', lang: 'en-IN' } }); });
  await page.route('**/api/stt', (r) => { const text = hears.length ? hears.shift() : ''; if (text) log.heard++; return r.fulfill({ json: { text, lang: /[\u0900-\u097F]/.test(text) ? 'hi-IN' : 'en-IN' } }); });
  await page.goto(url);
  return { ctx, page, log, hears };
}
function tone(seconds) {
  const n = Math.floor(8000 * seconds), b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(8000, 24); b.writeUInt32LE(16000, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  return b;
}
export const rows = (page, table) => page.evaluate((t) => new Promise((ok, bad) => { const q = indexedDB.open('panna'); q.onerror = () => bad(q.error); q.onsuccess = () => { const g = q.result.transaction(t).objectStore(t).getAll(); g.onsuccess = () => { q.result.close(); ok(g.result); }; }; }), table);
export async function until(what, f, ms = 30_000) {
  const end = Date.now() + ms;
  for (;;) { const v = await f(); if (v) return v; if (Date.now() > end) throw new Error(`Timed out: ${what}`); await new Promise((r) => setTimeout(r, 100)); }
}
export function ok(v, what) { if (!v) throw new Error(`Expected ${what}`); }
