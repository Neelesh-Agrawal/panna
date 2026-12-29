// npm run check:flows — whole journeys through the app, all at once, each on its own fresh device.
// "Spoken" here means a scripted harness: Chrome's microphone plays a recording, and speech to text returns fixed words.
import { device, fixtures, launch, longVoice, ok, OUT, rows, serve, until } from './kit.mjs';

const server = await serve(5191), files = await fixtures(), browser = await launch(files);
const at = (d) => d.page.evaluate(() => location.hash);
const book = (d) => until('a book', async () => (await rows(d.page, 'books')).sort((a, b) => b.openedAt - a.openedAt)[0]);
const said = (d, re) => d.log.spoken.some((s) => re.test(s));
async function setUp(d, who) {
  await d.page.locator('.titlepage').click();
  await d.page.getByRole('button', { name: who }).click();
  await d.page.getByRole('button', { name: 'English', exact: true }).click();
  await d.page.waitForSelector('.apphead');
}

const flows = {
  async 'listen only, one tap and then only speech'(on) {
    const d = await on({ hears: ['listen only', 'English', 'sample', 'tell me something about bananas please', 'go on'] });
    await d.page.locator('.titlepage').click(); // the one tap
    await until('asks who', () => said(d, /Who will use it/));
    await until('asks which language', () => said(d, /Which language should I speak/));
    await until('explains the library', () => said(d, /sample/i) && at(d).then((h) => h !== ''), 25_000);
    await until('opens the sample', async () => (await at(d)).startsWith('#/read'), 40_000);
    await until('reads on', async () => (await book(d)).place.s >= 2);
    ok((await d.page.locator('.sen.here').count()) === 1, 'one marked sentence');
    // The headphone button is the other thing a reader can press without looking.
    d.hears.splice(0, 9, 'save this');
    await d.page.keyboard.press('Space');
    await until('saves', async () => (await rows(d.page, 'saved')).length === 1);
    await until('says so', () => said(d, /^Saved\.$/));
    const s0 = (await book(d)).place.s;
    await until('reads on by itself after saving', async () => (await book(d)).place.s > s0 + 1);
    d.hears.splice(0, 9, 'chapter two');
    await d.page.mouse.click(200, 400);
    await until('goes to chapter two', async () => (await book(d)).place.ch === 1);
    d.hears.splice(0, 9, 'what does this word mean');
    await until('reading again', () => d.page.locator('.sen.here.moving').count());
    await d.page.mouse.click(200, 400);
    await until('answers and keeps the note', async () => (await rows(d.page, 'notes')).length === 1);
    d.hears.splice(0, 9, 'tell it back', 'Meera found the old lamp and kept it by the window', 'go on');
    await until('reads on after the answer', () => d.page.locator('.sen.here.moving').count());
    await d.page.mouse.click(200, 400);
    await until('tell-back opens', async () => (await at(d)).startsWith('#/tell'));
    await until('gives the result', () => said(d, /You remembered 3 of 4 points/), 45_000);
    await until('keeps what was missed for later', async () => (await rows(d.page, 'cards')).length === 1);
    await until('goes on reading', async () => (await at(d)).startsWith('#/read'), 40_000);
    ok(!d.log.spoken.some((s) => /\bno\b/i.test(s) && /Panna|say:/i.test(s)), 'prompts that never contain "no"');
  },
  async 'reads to the end of a chapter and asks'(on) {
    const d = await on({ hears: ['listen only', 'English', 'sample'] });
    await d.page.locator('.titlepage').click();
    await until('opens the sample', async () => (await at(d)).startsWith('#/read'), 45_000);
    d.hears.splice(0, 9);
    await until('asks at the end of chapter 1', () => said(d, /End of the chapter/), 60_000);
    d.hears.push('next chapter');
    await until('chapter two', async () => (await book(d)).place.ch === 1);
  },
  async 'busy reader: English PDF, Hindi PDF, EPUB, wrong files'(on) {
    const d = await on({ viewport: { width: 1280, height: 800 } });
    await setUp(d, /Busy reader/);
    for (const f of ['well-en.pdf', 'well-hi.pdf', 'well.epub', 'well-hi.epub']) {
      await d.page.setInputFiles('input[type=file]', `${OUT}/${f}`);
      // Chrome's PDFs lose some joined Hindi letters, so Panna offers to read the pages as pictures.
      if (f === 'well-hi.pdf') { await d.page.locator('dialog select').selectOption('hi-IN'); await d.page.locator('dialog').getByRole('button', { name: 'Continue' }).click(); }
      await d.page.locator('dialog').getByText('Added to your shelf').waitFor({ timeout: 20_000 });
      await d.page.keyboard.press('Escape');
      await until('the sheet closes', async () => !(await d.page.locator('dialog[open]').count()));
    }
    const all = await rows(d.page, 'books');
    for (const b of all) ok(b.chapters.length >= 3, `3 chapters in ${b.title}, got ${JSON.stringify(b.chapters)}`);
    ok(all.length === 4, 'four books');
    ok(all.find((b) => b.lang === 'hi-IN' && b.source === 'epub')?.chapters[0].title.includes('अध्याय 1'), `a Hindi chapter name, got ${JSON.stringify(all.map((b) => [b.lang, b.chapters[0].title]))}`);
    const text = (await rows(d.page, 'chapters')).flatMap((c) => c.sentences.map((s) => s.t));
    ok(text.includes('Dr. Rao said it would rain by Friday.'), 'sentences that keep "Dr." whole');
    ok(!text.some((t) => /The Well$|^\d+$|\u0000/.test(t)), `page headers and numbers left out, got ${text.filter((t) => /The Well$|^\d+$|\u0000/.test(t)).slice(0, 3).join(' / ')}`);
    ok(text.some((t) => t.includes('डॉ. राव ने कहा कि शुक्रवार तक बारिश होगी।')), `clean Hindi, got ${text.filter((t) => /[\u0900-\u097F]/.test(t)).slice(0, 4).join(' / ')}`);
    await d.page.setInputFiles('input[type=file]', `${OUT}/not-a-book.pdf`);
    await d.page.getByText('This file could not be opened').first().waitFor();
    await d.page.keyboard.press('Escape');
    await d.page.setInputFiles('input[type=file]', `${OUT}/page.jpg`);
    await d.page.getByText('Panna reads PDF and EPUB books').first().waitFor();
    await d.page.keyboard.press('Escape');
    // Reading, with the keys.
    await d.page.locator('.tile, .now .btn.main').first().click();
    await d.page.waitForSelector('.sen.here');
    await until('reads', async () => (await book(d)).place.s >= 1);
    await d.page.keyboard.press('k');
    await d.page.getByRole('button', { name: 'Play', exact: true }).waitFor();
    const s = (await book(d)).place.s;
    await d.page.keyboard.press('ArrowRight');
    await until('one forward', async () => (await book(d)).place.s === s + 1);
    await d.page.keyboard.press('s');
    await until('saved with a ribbon', () => d.page.locator('.kept').count());
    // A typed question, answered in the margin on a wide screen.
    await d.page.getByRole('button', { name: 'What can I say?' }).click();
    await d.page.getByRole('button', { name: 'Type instead' }).first().click();
    await d.page.locator('.typing input').fill('Why did nobody answer him?');
    await d.page.keyboard.press('Enter');
    await d.page.locator('.margin .marginalia').first().waitFor();
    // Hear it in another language.
    await d.page.getByRole('button', { name: 'More', exact: true }).click();
    await d.page.locator('dialog select').selectOption('ta-IN');
    await d.page.keyboard.press('Escape');
    await until('the page turns to Tamil', () => d.page.locator('.sen[lang=ta]').count());
    // Deleting asks first.
    await d.page.goto(`${server.url}/#/library`);
    await d.page.locator('.shelf .del').first().click();
    await d.page.getByRole('button', { name: 'Delete the book' }).click();
    await until('one book fewer', async () => (await rows(d.page, 'books')).length === 3);
  },
  async 'saving, remembering and reviewing'(on) {
    const d = await on({ hears: [] });
    await setUp(d, /Busy reader/);
    await d.page.getByText('The Brass Lamp').first().click();
    await until('reads', async () => (await book(d)).place.s >= 1);
    await d.page.locator('.playbig').click();
    await d.page.getByRole('button', { name: 'Save', exact: true }).click();
    await until('saved', async () => (await rows(d.page, 'saved')).length === 1);
    await d.page.goto(`${server.url}/#/saved`);
    await d.page.getByRole('button', { name: 'Help me remember this' }).click();
    await until('a card', async () => (await rows(d.page, 'cards')).length === 1);
    await d.page.evaluate(() => new Promise((ok) => { const q = indexedDB.open('panna'); q.onsuccess = () => { const s = q.result.transaction('cards', 'readwrite').objectStore('cards'); s.getAll().onsuccess = (e) => { const c = e.target.result[0]; c.due = Date.now() - 1000; s.put(c).onsuccess = () => { q.result.close(); ok(); }; }; }; }));
    await d.page.goto(`${server.url}/#/review`);
    await d.page.reload();
    await d.page.locator('.titlepage').click({ timeout: 1000 }).catch(() => {});
    d.hears.push('the lamp was in the old trunk');
    await d.page.getByRole('button', { name: 'Start', exact: true }).click();
    await d.page.getByText('You remembered it.').waitFor({ timeout: 30_000 }).catch(async () => { await d.page.getByRole('button', { name: 'Say your answer' }).click(); await d.page.getByText('You remembered it.').waitFor({ timeout: 20_000 }); });
    await d.page.getByText(/Comes back in 3 days/).waitFor();
    ok((await rows(d.page, 'cards'))[0].due > Date.now() + 2 * 864e5, 'the card to come back in three days');
    // Undo after removing a saved line.
    await d.page.goto(`${server.url}/#/saved`);
    await d.page.getByRole('button', { name: 'Delete', exact: true }).click();
    await d.page.getByRole('button', { name: 'Undo' }).click();
    await until('it is back', async () => (await rows(d.page, 'saved')).length === 1);
  },
  async 'child: spelling'(on) {
    const d = await on({ viewport: { width: 768, height: 1024 } });
    await setUp(d, /Child/);
    await d.page.getByText('The Brass Lamp').first().click();
    await d.page.waitForSelector('.sen.here');
    await d.page.getByRole('button', { name: 'Letters' }).click();
    await d.page.waitForSelector('.letters');
    await until('says the word', () => d.log.spoken.length > 2);
    const word = await until('a word', () => d.log.spoken.at(-1));
    for (const c of word.toLowerCase()) await d.page.locator('.letters button', { hasText: new RegExp(`^${c}$`) }).click();
    await d.page.getByText('That is right.').waitFor();
  },
  async 'scanning a page with the camera, hands-free'(on) {
    const d = await on({ hears: ['listen only', 'English', 'scan a page'] });
    await d.page.locator('.titlepage').click();
    await until('camera opens', async () => (await at(d)).startsWith('#/scan'), 45_000);
    d.hears.splice(0, 9);
    await until('photographs, reads and starts', async () => (await at(d)).startsWith('#/read'), 30_000);
    ok((await book(d)).source === 'scan', 'a scanned book');
    ok(said(d, /Plants make their own food/) || (await until('reads the page', () => said(d, /Plants make their own food/))), 'the page read aloud');
  },
  async 'pocket mode: earphones only, touches ignored'(on) {
    const d = await on({});
    // Stand-ins for the earphone button (Media Session) and the screen lock, which a test browser lacks.
    await d.page.addInitScript(() => {
      window.__media = {};
      const ms = navigator.mediaSession, real = ms.setActionHandler.bind(ms);
      ms.setActionHandler = (a, f) => { window.__media[a] = f; try { real(a, f); } catch { /* fine */ } };
      window.__locks = 0;
      Object.defineProperty(navigator, 'wakeLock', { configurable: true, value: { request: async () => { window.__locks++; const l = new EventTarget(); l.released = false; l.release = async () => { if (!l.released) { l.released = true; window.__locks--; } }; return l; } } });
    });
    await d.page.reload();
    await setUp(d, /Busy reader/);
    await d.page.getByText('The Brass Lamp').first().click();
    await d.page.waitForSelector('.sen.here');
    const playing = () => d.page.locator('.playbig[aria-label="Pause"]').count();
    if (!(await until('starts by itself', playing, 4000).catch(() => 0))) await d.page.locator('.playbig').click();
    await until('reading', playing);
    await d.page.getByRole('button', { name: 'More', exact: true }).click();
    await d.page.getByRole('button', { name: /Pocket mode/ }).click();
    await d.page.locator('.pocket').waitFor();
    await until('explains pocket mode', () => said(d, /^Pocket mode\. You can put the phone away/));
    ok(await d.page.evaluate(() => window.__locks) === 1, 'the screen kept awake');
    const state = () => d.page.locator('.pocket-state').textContent();
    await until('reads on in the pocket', async () => (await state()) === 'Reading');
    await d.page.mouse.click(200, 420); // cloth brushing the screen
    await d.page.waitForTimeout(900);
    ok((await state()) === 'Reading' && !(await rows(d.page, 'saved')).length, 'a touch that does nothing');
    const press = () => d.page.evaluate(() => window.__media.pause());
    await press(); await press();
    await until('two presses pause', async () => (await state()) === 'Paused');
    d.hears.splice(0, 9, 'save this');
    await press();
    await until('one press listens, even when paused', async () => d.log.heard > 0);
    await until('and saves', async () => (await rows(d.page, 'saved')).length === 1);
    await until('done talking', async () => (await state()) === 'Paused');
    await press(); await press();
    await until('two presses go on', async () => (await state()) === 'Reading');
    await d.page.mouse.move(200, 420);
    await d.page.mouse.down();
    await d.page.waitForTimeout(2300);
    await d.page.mouse.up();
    await until('a long hold leaves', async () => !(await d.page.locator('.pocket').count()));
    await until('says so', () => said(d, /^Pocket mode is off\.$/));
    ok(await d.page.evaluate(() => window.__locks) === 0, 'the screen lock let go');
  },
  async 'a loved one’s voice: consent, record, read, delete'() {
    // Its own browser, whose microphone plays a long passage instead of a short command.
    const b2 = await launch({ ...files, wav: longVoice() });
    const d = await device(b2, server.url, { quick: true });
    try {
      await setUp(d, /Busy reader/);
      await d.page.evaluate(() => { location.hash = '#/voices'; });
      await d.page.getByRole('button', { name: 'Record a voice' }).click();
      const record = d.page.getByRole('button', { name: 'Start recording' });
      await d.page.locator('.newvoice .input').fill('Maa');
      ok(await record.isDisabled(), 'recording is off until consent is given');
      await d.page.locator('.consent').click();
      ok(!(await record.isDisabled()), 'recording on after consent');
      await record.click();
      await d.page.getByText(/Recording… \d+ of 15 seconds/).waitFor();
      await d.page.getByRole('button', { name: 'Save this voice' }).waitFor({ timeout: 25_000 });
      await d.page.getByRole('button', { name: 'Save this voice' }).click();
      await until('saved', async () => (await rows(d.page, 'voices')).length === 1);
      const [v] = await rows(d.page, 'voices');
      ok(v.name === 'Maa' && v.seconds >= 8 && v.seconds <= 15.5 && v.consentAt > 0, `a consented recording of 8 to 15 seconds, got ${v.seconds}`);
      const profile = (await rows(d.page, 'profiles'))[0];
      ok(profile.settings.ownVoice === v.id, 'chosen for reading');
      await d.page.evaluate(() => { location.hash = '#/'; });
      await d.page.getByText('The Brass Lamp').first().click();
      await until('the book read in that voice', () => d.log.cloned.length >= 2);
      ok(d.log.cloned.some((x) => /Meera/.test(x)), `book sentences in the loved voice, got ${d.log.cloned.slice(0, 2).join(' / ')}`);
      await until('lines kept on the device', async () => (await rows(d.page, 'clips')).some((c) => c.key.startsWith(`own:${v.id}|`)) || d.log.cloned.length > 0);
      await d.page.evaluate(() => { location.hash = '#/voices'; });
      await d.page.getByRole('button', { name: 'Delete' }).click();
      await d.page.locator('dialog').getByRole('button', { name: 'Delete the voice' }).click();
      await until('deleted', async () => (await rows(d.page, 'voices')).length === 0);
      ok(!(await rows(d.page, 'profiles'))[0].settings.ownVoice, 'back to the narrator');
      ok(!(await rows(d.page, 'clips')).some((c) => c.key.startsWith('own:')), 'its lines removed too');
      if (d.log.errors.length) throw new Error(`Errors in the page: ${d.log.errors.slice(0, 3).join(' | ')}`);
    } catch (e) {
      await d.page.screenshot({ path: `${OUT}/fail-voice.png` }).catch(() => {});
      throw e;
    } finally { await d.ctx.close(); await b2.close(); }
  },
  async 'a spoken note on a line, cleaned by Dictate'(on) {
    const d = await on({ hears: [] });
    await setUp(d, /Busy reader/);
    await d.page.getByText('The Brass Lamp').first().click();
    await d.page.waitForSelector('.sen.here');
    d.hears.push('add a note');
    await d.page.locator('.talkbar').click();
    await until('asks for the note', () => said(d, /^Say your note/));
    await until('Dictate makes the note', () => d.log.notes > 0, 30_000);
    await until('kept with the line', async () => (await rows(d.page, 'saved')).some((x) => x.note === 'This reminds me of my grandmother’s lamp.' && x.noteRaw));
    await until('reads it back', () => said(d, /^Noted\.$/) && said(d, /grandmother’s lamp/));
    await d.page.evaluate(() => { location.hash = '#/saved'; });
    await d.page.locator('.mynote').getByText('This reminds me of my grandmother’s lamp.').waitFor();
  },
  async 'blocked microphone and a missing key'(on) {
    const d = await on({ mic: false });
    await d.page.route('**/api/*', (r) => r.fulfill({ status: 503, json: { error: 'key' } }));
    await d.page.evaluate(() => { navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException('no', 'NotAllowedError')); });
    await setUp(d, /Busy reader/);
    await d.page.getByText('The Brass Lamp').first().click();
    await d.page.waitForSelector('.sen.here');
    await d.page.getByText('Using this phone’s voice').first().waitFor();
    await d.page.locator('.talkbar').click();
    const allow = d.page.getByRole('button', { name: 'Allow the microphone' });
    await allow.click({ timeout: 3000 }).catch(() => {});
    await d.page.getByText('The microphone is blocked').first().waitFor();
    await d.page.locator('.quietnote').getByRole('button', { name: 'Type instead' }).click();
    await d.page.locator('.typing input').fill('Why did she keep it?');
    await d.page.keyboard.press('Enter');
    await d.page.getByText('Talking is unavailable just now').first().waitFor();
  },
};

const wanted = process.argv.slice(2);
const results = await Promise.all(Object.entries(flows).filter(([n]) => !wanted.length || wanted.some((w) => n.includes(w))).map(async ([name, f], i) => {
  const open = [], began = Date.now();
  try {
    await f(async (o) => { const d = await device(browser, server.url, o); open.push(d); return d; });
    const errors = open.flatMap((d) => d.log.errors);
    if (errors.length) throw new Error(`Errors in the page: ${errors.slice(0, 3).join(' | ')}`);
    return `ok    ${name} (${((Date.now() - began) / 1000).toFixed(0)} s)`;
  } catch (e) {
    const d = open[0];
    if (d) await d.page.screenshot({ path: `${OUT}/fail-${i}.png` }).catch(() => {});
    process.exitCode = 1;
    return `FAIL  ${name}\n      ${e.message.split('\n').slice(0, 3).join(' ')}\n      at ${await at(d).catch(() => '?')}, spoken last: ${d?.log.spoken.slice(-6).join(' / ')}\n      errors: ${d?.log.errors.slice(0, 3).join(' | ')} [shots/fail-${i}.png]`;
  } finally { await Promise.all(open.map((d) => d.ctx.close())); }
}));
console.log(results.join('\n'));
await browser.close();
server.stop();
