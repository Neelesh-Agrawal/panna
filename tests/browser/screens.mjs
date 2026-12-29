// npm run check:screens — every screen at eight sizes, by day and by night. Saves pictures to shots/
// and fails on sideways scrolling, targets under 48 px, cut-off controls, or text below AA contrast.
import { device, fixtures, launch, OUT, serve, until, VIEWPORTS } from './kit.mjs';
import { mkdirSync } from 'node:fs';

const server = await serve(5192), browser = await launch(await fixtures());
mkdirSync(`${OUT}/screens`, { recursive: true });
const problems = [];
let pictures = 0;

/** Runs in the page: what a careful eye with a ruler would look for. */
function inspect() {
  const bad = [];
  const root = document.documentElement;
  if (root.scrollWidth > innerWidth + 1) bad.push(`scrolls sideways by ${root.scrollWidth - innerWidth}px`);
  const seen = (e) => { const r = e.getBoundingClientRect(), s = getComputedStyle(e); return r.width > 1 && r.height > 1 && s.visibility !== 'hidden' && s.opacity !== '0' && !e.closest('.sr, .skip, [hidden]') && (!document.querySelector('dialog[open]') || e.closest('dialog')); };
  for (const e of document.querySelectorAll('button, a, input:not([type=file]), select')) {
    if (!seen(e)) continue;
    const r = e.getBoundingClientRect(), name = (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30);
    if (!e.matches('.pencil') && (r.height < 47.5 || r.width < 43.5)) bad.push(`small target "${name}" ${Math.round(r.width)}x${Math.round(r.height)}`);
    if (r.left < -1 || r.right > innerWidth + 1) bad.push(`"${name}" runs off the side`);
    if (e.matches('button, a') && !name) bad.push(`a button without a name: ${e.className}`);
  }
  const rgb = (c) => { const x = document.createElement('canvas').getContext('2d', { willReadFrequently: true }); x.fillStyle = c; x.fillRect(0, 0, 1, 1); return [...x.getImageData(0, 0, 1, 1).data]; };
  const cache = new Map(), colour = (c) => cache.get(c) ?? cache.set(c, rgb(c)).get(c);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const walk = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const told = new Set();
  while (walk.nextNode()) {
    const e = walk.currentNode.parentElement, text = walk.currentNode.textContent.trim();
    if (!text || !e || !seen(e) || e.closest('.camera, option, script, style, [aria-hidden=true], :disabled')) continue;
    let back = null, unsure = false;
    for (let p = e; p && !back; p = p.parentElement) { const s = getComputedStyle(p); if (s.backgroundImage !== 'none' && !/noise|svg/.test(s.backgroundImage)) unsure = true; const c = colour(s.backgroundColor); if (c[3] > 250) back = c; }
    if (unsure) continue;
    const s = getComputedStyle(e), a = lum(colour(s.color)), b = lum(back ?? [255, 255, 255]), ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && Number(s.fontWeight) >= 700);
    if (ratio < (big ? 3 : 4.5)) { const m = `contrast ${ratio.toFixed(1)} "${text.slice(0, 25)}"`; if (!told.has(m)) { told.add(m); bad.push(m); } }
  }
  return bad;
}
async function shoot(d, name, tag) {
  await d.page.evaluate(() => document.fonts.ready);
  await d.page.waitForTimeout(250);
  await d.page.screenshot({ path: `${OUT}/screens/${name}-${tag}.png` });
  pictures++;
  for (const b of await d.page.evaluate(inspect)) problems.push(`${name} ${tag}: ${b}`);
}

async function tour([width, height], scheme) {
  const d = await device(browser, server.url, { viewport: { width, height }, scheme, quick: false }), { page } = d, tag = `${width}-${scheme === 'dark' ? 'night' : 'day'}`;
  const snap = (n) => shoot(d, n, tag);
  const visit = async (hash, sel) => { await page.evaluate((h) => { location.hash = h; }, hash); await page.waitForSelector(sel); };
  try {
    await page.waitForSelector('.titlepage'); await snap('01-title');
    await page.locator('.titlepage').click(); await page.waitForSelector('.cardlist'); await snap('02-who');
    await page.getByRole('button', { name: /Busy reader/ }).click(); await page.waitForSelector('.langs'); await snap('03-language');
    await page.getByRole('button', { name: 'English', exact: true }).click(); await page.waitForSelector('.apphead'); await snap('04-library-empty');
    await visit('#/saved', '.empty'); await snap('05-saved-empty');
    await visit('#/review', '.empty'); await snap('06-review-empty');
    await visit('#/library', '.apphead');
    await page.getByText('पौधों की रसोई').first().click(); await page.waitForSelector('.sen.here'); await page.waitForSelector('.sen.moving'); await snap('07-reader-hindi');
    await visit('#/library', '.apphead');
    await page.getByText('The Brass Lamp').first().click(); await page.waitForSelector('.sen.moving'); await snap('08-reader');
    await page.keyboard.press('k');
    await page.keyboard.press('s'); await page.waitForSelector('.kept');
    for (let i = 0; i < 4; i++) await page.keyboard.press('ArrowRight');
    await page.getByRole('button', { name: 'What can I say?' }).click(); await page.getByRole('button', { name: 'Type instead' }).first().click(); await page.locator('.typing input').fill('Why did she keep the lamp?'); await snap('09-type');
    await page.keyboard.press('Enter'); await page.waitForSelector('.margin .marginalia', { state: 'attached' }); await page.waitForTimeout(1500); await snap('10-reader-answer');
    await page.getByRole('button', { name: 'More', exact: true }).click(); await snap('11-more');
    await page.getByRole('button', { name: /Pocket mode/ }).click(); await page.waitForSelector('.pocket'); await page.waitForTimeout(600); await snap('11b-pocket');
    await page.keyboard.press('Escape'); await until('pocket closed', async () => !(await page.locator('.pocket').count()));
    await until('sheet closed', async () => !(await page.locator('dialog[open]').count()));
    await visit('#/library', '.now'); await snap('12-library');
    await visit('#/saved', '.keepsakes'); await snap('13-saved');
    await visit('#/settings', '.setitem'); await snap('14-settings');
    await visit('#/voices', '.voices'); await snap('14b-voices');
    await page.getByRole('button', { name: 'Record a voice' }).click(); await page.locator('.newvoice .input').fill('Maa'); await page.locator('.consent').click(); await snap('14c-voice-new');
    await page.getByRole('button', { name: 'Cancel', exact: true }).click();
    const id = await page.evaluate(() => new Promise((ok) => { const q = indexedDB.open('panna'); q.onsuccess = () => { const g = q.result.transaction('books').objectStore('books').getAll(); g.onsuccess = () => { q.result.close(); ok(g.result.find((b) => b.lang === 'en-IN').id); }; }; }));
    await visit(`#/spell/${id}`, '.letters'); await snap('15-spelling');
    d.hears.splice(0, 9, 'Meera found the lamp in the trunk and she kept it');
    await visit(`#/tell/${id}`, '.foot'); await snap('16-tell');
    await page.waitForSelector('.points', { timeout: 40_000 }); await snap('17-tell-result');
    await visit('#/scan', '.camera, .focuspage'); await page.waitForTimeout(600); await snap('18-scan');
  } catch (e) { problems.push(`${tag}: the tour stopped: ${e.message.split('\n')[0]}`); await page.screenshot({ path: `${OUT}/screens/stopped-${tag}.png` }).catch(() => {}); }
  for (const e of d.log.errors) problems.push(`${tag}: page error: ${e.slice(0, 160)}`);
  await d.ctx.close();
}
async function gallery(width) {
  const d = await device(browser, `${server.url}/states?dev=1`, { viewport: { width, height: 900 } });
  await d.page.waitForSelector('.gallery');
  for (const b of await d.page.evaluate(inspect)) problems.push(`states ${width}: ${b}`);
  await d.page.screenshot({ path: `${OUT}/screens/states-${width}.png`, fullPage: true }); pictures++;
  await d.ctx.close();
}
/** The hardest cases: Hindi menus, very large text, high contrast and a phone on its side. */
async function hard(name, who, [width, height], contrast) {
  const d = await device(browser, server.url, { viewport: { width, height }, scheme: contrast ? 'dark' : 'light', quick: false }), { page } = d, tag = `${width}-${contrast ? 'night' : 'day'}`;
  const snap = (n) => shoot(d, `${name}-${n}`, tag);
  try {
    await page.locator('.titlepage').click(); await page.getByRole('button', { name: who }).click();
    await page.getByRole('button', { name: 'हिन्दी', exact: true }).click(); await page.waitForSelector('.apphead'); await snap('library');
    await page.evaluate(() => { location.hash = '#/settings'; }); await page.waitForSelector('.setitem');
    if (contrast) await page.locator('.setitem', { hasText: 'गहरे रंग' }).locator('.pick').first().click();
    await snap('settings');
    await page.evaluate(() => { location.hash = '#/library'; }); await page.waitForSelector('.apphead');
    await page.getByText('पौधों की रसोई').first().click(); await page.waitForSelector('.sen.here.moving', { timeout: 60_000 }); await snap('reader');
    if (who.source !== 'Listen only') { await page.locator('.tools button').last().click(); await snap('sheet'); }
  } catch (e) { problems.push(`${name} ${tag}: the tour stopped: ${e.message.split('\n')[0]}`); await page.screenshot({ path: `${OUT}/screens/stopped-${name}-${tag}.png` }).catch(() => {}); }
  for (const e of d.log.errors) problems.push(`${name} ${tag}: page error: ${e.slice(0, 160)}`);
  await d.ctx.close();
}
// Eight at a time: quick without making the computer struggle.
const only = process.argv[2]; // for example: node tests/browser/screens.mjs 390
const jobs = [...VIEWPORTS.filter(([w]) => !only || w === Number(only)).flatMap((v) => ['light', 'dark'].map((s) => () => tour(v, s))), () => gallery(390), () => gallery(1280),
  () => hard('elder', /Elderly/, [360, 800], false), () => hard('elder', /Elderly/, [360, 800], true), () => hard('elder', /Elderly/, [1280, 800], true), () => hard('listen', /Listen only/, [360, 800], true), () => hard('child', /Child/, [360, 800], false), () => hard('sideways', /Learns by/, [844, 390], false)];
await Promise.all(Array.from({ length: 8 }, async () => { while (jobs.length) await jobs.shift()(); }));
await browser.close();
server.stop();
console.log(`${pictures} pictures in shots/screens`);
const same = new Map();
for (const p of problems) { const k = p.replace(/^(\S+) \d+-(day|night)/, '$1'); same.set(k, [...(same.get(k) ?? []), p.match(/\d+-(day|night)/)?.[0]]); }
for (const [k, v] of same) console.log(`- ${k}  [${v.join(', ')}]`);
process.exitCode = problems.length ? 1 : 0;
