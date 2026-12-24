import { useCallback, useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { LANGS, LANG_SELF, type Lang } from '../books/lang';
import { pageProblem } from '../books/scanned';
import { appLang, go, promptLang, stateText, t as tr, useApp, useT } from './store';
import { ApiError, scanPages, type ScanPage } from '../engine/api';
import * as player from '../engine/player';
import { begin, handsFree, live, openAndRead, say, takeTaps } from '../engine/talk';
import { sound } from '../engine/sounds';
import { STATES, type StateId } from '../strings/states';
import { InkLine, StateNote } from '../ui/kit';
import { Icon } from '../ui/icons';

type View = { at: 'ask' } | { at: 'aim'; hint: string } | { at: 'reading' } | { at: 'stopped'; state: StateId };
const TRIES = 3;

/** How bright and how sharp a small grey copy of the frame is. */
export function look(px: Uint8ClampedArray, w: number, h: number) {
  const g = new Float32Array(w * h);
  let light = 0;
  for (let i = 0; i < g.length; i++) { g[i] = px[i * 4] * 0.3 + px[i * 4 + 1] * 0.59 + px[i * 4 + 2] * 0.11; light += g[i]; }
  let sum = 0, sq = 0, n = 0;
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const k = y * w + x, l = 4 * g[k] - g[k - 1] - g[k + 1] - g[k - w] - g[k + w]; sum += l; sq += l * l; n++; }
  return { grey: g, light: light / g.length, sharp: sq / n - (sum / n) ** 2 };
}
export const moved = (a: Float32Array, b: Float32Array) => { let d = 0; for (let i = 0; i < a.length; i++) d += Math.abs(a[i] - b[i]); return d / a.length; };

export function Scan() {
  const t = useT();
  const listenOnly = useApp((s) => s.profile!.kind === 'listen');
  const [view, setView] = useState<View>({ at: 'ask' });
  const [still, setStill] = useState(false);
  const [lang, setLang] = useState<Lang>(appLang());
  const langRef = useRef(lang);
  langRef.current = lang;
  const video = useRef<HTMLVideoElement>(null), file = useRef<HTMLInputElement>(null);
  const stream = useRef<MediaStream | null>(null), snapNow = useRef(false), run = useRef(0);

  const close = useCallback(() => { run.current++; stream.current?.getTracks().forEach((x) => x.stop()); stream.current = null; }, []);

  const finish = async (page: ScanPage) => {
    const { addScannedPage } = await import('../books/add');
    const r = await addScannedPage(page, langRef.current);
    if (!r) return setView({ at: 'stopped', state: 'noText' });
    close();
    player.close();
    await openAndRead(r.id);
  };
  const failed = async (e: unknown, n: number) => {
    const state: StateId = e instanceof ApiError ? (e.code === 'offline' ? 'offline' : e.code === 'key' || e.code === 'credits' ? 'noKey' : e.code === 'bad' ? 'scanFailed' : 'busy') : 'scanFailed';
    if (!(e instanceof ApiError)) console.error(e);
    close();
    setView({ at: 'stopped', state });
    if (live(n)) await say(stateText(state), promptLang());
  };

  /** Aim, wait for a steady picture, photograph, read, and either finish or say what to fix. */
  const start = useCallback(async () => {
    close();
    const mine = run.current;
    const n = begin();
    try {
      stream.current = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 2560 }, height: { ideal: 1920 } } });
    } catch {
      setView({ at: 'stopped', state: 'cameraBlocked' });
      await say(stateText('cameraBlocked'));
      return;
    }
    if (mine !== run.current) { stream.current?.getTracks().forEach((x) => x.stop()); return; }
    flushSync(() => setView({ at: 'aim', hint: tr('scan.hold') })); // the picture below needs the video on the page
    const show = async () => { const v = video.current; if (v) { v.srcObject = stream.current; await v.play().catch(() => {}); } };
    await show();
    void say(tr('scan.hold'));

    const w = 160, h = 120, small = document.createElement('canvas');
    small.width = w; small.height = h;
    const g = small.getContext('2d', { willReadFrequently: true })!;
    let best: ScanPage | null = null;
    for (let attempt = 1; attempt <= TRIES; attempt++) {
      const shot = await steady(g, w, h, mine, n);
      if (!shot || mine !== run.current) return;
      void sound('shutter');
      setView({ at: 'reading' });
      if (attempt === 1 || handsFree()) void say(tr('scan.got'));
      let page: ScanPage | undefined;
      try {
        [page] = await scanPages([shot], langRef.current);
      } catch (e) {
        if (mine === run.current) await failed(e, n);
        return;
      }
      if (mine !== run.current) return;
      const problem = pageProblem(page);
      if (page && (!best || size(page) > size(best))) best = page;
      if (!problem) return finish(page!);
      if (attempt === TRIES) break;
      flushSync(() => setView({ at: 'aim', hint: stateText(problem) }));
      await show();
      await say(stateText(problem));
      if (mine !== run.current) return;
    }
    if (best && size(best) > 0) { await say(stateText('threeTries')); return finish(best); }
    close();
    setView({ at: 'stopped', state: 'noText' });
    await say(stateText('noText'));
    // `finish` and `failed` only use refs and setters, so they never go stale.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [close]);

  async function steady(g: CanvasRenderingContext2D, w: number, h: number, mine: number, n: number): Promise<Blob | null> {
    let last: Float32Array | null = null, since = 0, warned = 0;
    const began = Date.now();
    snapNow.current = false;
    while (mine === run.current) {
      await new Promise((r) => setTimeout(r, 120));
      const v = video.current;
      if (!v?.videoWidth) continue;
      g.drawImage(v, 0, 0, w, h);
      const { grey, light, sharp } = look(g.getImageData(0, 0, w, h).data, w, h);
      const calm: boolean = !!last && moved(grey, last) < 3.2;
      last = grey;
      const wrong: StateId | null = light < 45 ? 'dark' : sharp < 18 ? 'blurry' : null;
      since = calm && !wrong ? since || Date.now() : 0;
      setStill(!!since);
      if (snapNow.current || (since && Date.now() - since > 1000 && Date.now() - began > 1500)) { setStill(false); return photo(v); }
      if (wrong && calm && Date.now() - Math.max(began, warned) > 5000 && live(n)) { warned = Date.now(); setView({ at: 'aim', hint: stateText(wrong) }); void say(stateText(wrong)); }
    }
    return null;
  }

  useEffect(() => {
    player.pause();
    const release = takeTaps(() => { if (stream.current) snapNow.current = true; else void start(); });
    void (async () => {
      const state = await navigator.permissions?.query({ name: 'camera' as PermissionName }).then((p) => p.state, () => 'prompt');
      if (state === 'granted') return start();
      if (!listenOnly) return;
      begin();
      if (await say(stateText('cameraAsk'))) await start();
    })();
    return () => { release(); close(); begin(); };
  }, [close, listenOnly, start]);

  const fromPhone = async (f: File | undefined) => {
    if (!f) return;
    close();
    const n = begin();
    setView({ at: 'reading' });
    void say(tr('scan.got'));
    try {
      const [page] = await scanPages([await shrink(f)], lang);
      if (pageProblem(page) === 'noText') { setView({ at: 'stopped', state: 'noText' }); await say(stateText('noText')); return; }
      await finish(page);
    } catch (e) { await failed(e, n); }
  };
  const picker = <input ref={file} type="file" hidden accept="image/*" onChange={(e) => { void fromPhone(e.target.files?.[0]); e.target.value = ''; }} />;
  const leave = () => { close(); go({ at: 'library' }); };

  if (view.at === 'aim') return (
    <main className="camera" aria-label={t('scan.title')}>
      <video ref={video} playsInline muted aria-label={t('scan.view')} />
      <header><button type="button" className="iconbtn" aria-label={t('act.back')} onClick={leave}><Icon name="back" /></button><span>{t('scan.title')}</span></header>
      <div className={`corners ${still ? 'still' : ''}`} aria-hidden="true" />
      <footer><p className="say" role="status">{still ? t('scan.still') : view.hint}</p><button type="button" className="shutter" aria-label={t('scan.shutter')} onClick={() => { snapNow.current = true; }}><i /></button></footer>
    </main>
  );
  return (
    <main className="focuspage">
      <header><button type="button" className="iconbtn" aria-label={t('act.back')} onClick={leave}><Icon name="back" /></button><p>{t('scan.title')}</p></header>
      <div className="mid">
        {view.at === 'reading' ? <><h1 className="q">{t('st.readingScan.t')}</h1><p className="quiet" style={{ margin: '0.75rem 0 1.5rem' }}>{t('st.readingScan.b')}</p><InkLine mode="think" /></>
          : view.at === 'stopped' ? <StateNote id={view.state} live act={STATES[view.state][0] === 'Permission' ? () => file.current?.click() : undefined} more={[{ label: t('act.retry'), onClick: () => void start() }]} />
          : <><h1 className="q">{t('scan.hold')}</h1><div style={{ marginTop: '1.5rem' }}><StateNote id="cameraAsk" /></div><label className="field" style={{ marginTop: '1rem' }}><span>{t('scan.lang')}</span><select className="select" value={lang} onChange={(e) => setLang(e.target.value as Lang)}>{LANGS.map((l) => <option key={l} value={l}>{LANG_SELF[l]}</option>)}</select></label></>}
      </div>
      {view.at !== 'reading' && <div className="foot">{view.at === 'ask' && <button type="button" className="btn main" onClick={() => void start()}><Icon name="camera" />{t('scan.start')}</button>}<button type="button" className="btn" onClick={() => file.current?.click()}><Icon name="photos" />{t('scan.gallery')}</button></div>}
      {picker}
    </main>
  );
}

const size = (p: ScanPage) => p.blocks.reduce((n, b) => n + b.text.length, 0);
/** At most 2,000 pixels on the long side: plenty for print, and small enough to send quickly. */
function toJpeg(src: CanvasImageSource, w: number, h: number): Promise<Blob> {
  const k = Math.min(1, 2000 / Math.max(w, h)), c = document.createElement('canvas');
  c.width = Math.round(w * k); c.height = Math.round(h * k);
  c.getContext('2d')!.drawImage(src, 0, 0, c.width, c.height);
  return new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error('The photo could not be made'))), 'image/jpeg', 0.85));
}
const photo = (v: HTMLVideoElement) => toJpeg(v, v.videoWidth, v.videoHeight);
async function shrink(f: File) { const b = await createImageBitmap(f); const out = await toJpeg(b, b.width, b.height); b.close(); return out; }
