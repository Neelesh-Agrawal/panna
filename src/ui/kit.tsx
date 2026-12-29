import { useEffect, useRef, type ReactNode } from 'react';
import { closeToast, useApp, useT } from '../app/store';
import type { Params } from '../strings';
import { STATES, stateKey, type StateId } from '../strings/states';
import { en, type Key } from '../strings/en';
import { mic } from '../engine/talk';
import { Icon } from './icons';

/** The listening and thinking mark: one ink line that moves with the voice. */
export function InkLine({ mode }: { mode: 'voice' | 'think' }) {
  const path = useRef<SVGPathElement>(null);
  useEffect(() => {
    const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const n = 48, trail = new Array<number>(n).fill(0);
    let frame = 0, raf = 0;
    const draw = () => {
      frame++;
      if (frame % 2 === 0) { trail.shift(); trail.push(mode === 'voice' ? mic.level : 0.16 + 0.1 * Math.sin(frame / 22)); }
      let d = 'M0 17';
      for (let i = 1; i < n; i++) {
        const x = (i / (n - 1)) * 300, edge = Math.min(1, i / 6, (n - 1 - i) / 6);
        const y = 17 + (trail[i] * 15 + 0.6) * edge * Math.sin(i * 1.15 + (still ? 0 : frame / 9));
        d += ` S${(x - 3).toFixed(1)} ${y.toFixed(1)} ${x.toFixed(1)} ${y.toFixed(1)}`;
      }
      path.current?.setAttribute('d', d);
      if (still && frame % 2) { setTimeout(() => { raf = requestAnimationFrame(draw); }, 150); return; }
      raf = requestAnimationFrame(draw);
    };
    draw();
    return () => cancelAnimationFrame(raf);
  }, [mode]);
  return <svg className="ink" viewBox="0 0 300 34" preserveAspectRatio="none" aria-hidden="true"><path ref={path} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" vectorEffect="non-scaling-stroke" /></svg>;
}

export interface Act { label: string; onClick: () => void; main?: boolean; bad?: boolean }
export const Buttons = ({ acts }: { acts: Act[] }) => <div className="btns">{acts.map((a) => <button key={a.label} type="button" className={`btn ${a.main ? 'main' : ''} ${a.bad ? 'bad' : ''}`} onClick={a.onClick}>{a.label}</button>)}</div>;

/** One state from the catalogue: an icon, plain words and at most one clear way forward (plus extras). */
export function StateNote({ id, params, act, more = [], boxed, live, children }: { id: StateId; params?: Params; act?: () => void; more?: Act[]; boxed?: boolean; live?: boolean; children?: ReactNode }) {
  const t = useT();
  const [kind, tone, icon] = STATES[id];
  const label = stateKey(id, 'a');
  const acts: Act[] = [...(act ? [{ label: label in en ? t(label) : t('act.retry'), onClick: act, main: true }] : []), ...more];
  return (
    <div className={`note ${tone} ${boxed ? 'boxed' : ''}`} role={live ? 'status' : undefined}>
      <Icon name={icon} />
      <b>{t(stateKey(id, 't'), params)}</b>
      <p>{t(stateKey(id, 'b'), params)}</p>
      {kind === 'Loading' && <InkLine mode="think" />}
      {children}
      {acts.length > 0 && <Buttons acts={acts} />}
    </div>
  );
}
export function Empty({ id, acts = [] }: { id: StateId; acts?: Act[] }) {
  const t = useT();
  return <div className="empty"><Icon name={STATES[id][2]} /><h2>{t(stateKey(id, 't'))}</h2><p>{t(stateKey(id, 'b'))}</p>{acts.length > 0 && <Buttons acts={acts} />}</div>;
}

/** The browser's own dialog, which handles focus, Escape and screen readers. */
export function Sheet({ title, onClose, children, box }: { title: string; onClose: () => void; children: ReactNode; box?: boolean }) {
  const t = useT();
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  return (
    <dialog ref={ref} className={box ? 'box' : 'sheet'} aria-labelledby="sheet-title" onCancel={(e) => { e.preventDefault(); onClose(); }} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {box ? <h2 id="sheet-title">{title}</h2> : <div className="sheethead"><h2 id="sheet-title">{title}</h2><button type="button" className="iconbtn" onClick={onClose} aria-label={t('act.close')}><Icon name="close" /></button></div>}
      {children}
    </dialog>
  );
}

/** Yes or cancel. The cautious choice has the focus, and a destructive one is in brick. */
export function ConfirmHost() {
  const t = useT();
  const ask = useApp((s) => s.ask);
  if (!ask) return null;
  const label = stateKey(ask.state, 'a') as Key;
  const bad = STATES[ask.state][1] === 'bad';
  return (
    <Sheet box key={ask.state} title={t(stateKey(ask.state, 't'), ask.params)} onClose={() => ask.resolve(false)}>
      <p>{t(stateKey(ask.state, 'b'), ask.params)}</p>
      <div className="btns">
        <button type="button" className="btn" autoFocus={bad} onClick={() => ask.resolve(false)}>{t('act.cancel')}</button>
        <button type="button" className={`btn ${bad ? 'bad' : 'main'}`} autoFocus={!bad} onClick={() => ask.resolve(true)}>{label in en ? t(label) : t('act.yes')}</button>
      </div>
    </Sheet>
  );
}

export function ToastHost() {
  const t = useT();
  const toast = useApp((s) => s.toast);
  if (!toast) return null;
  const icon = STATES[toast.state][2];
  const label = stateKey(toast.state, 'a');
  return (
    <div className="toast" key={toast.id}>
      <Icon name={icon} className={icon} />
      <div><b>{t(stateKey(toast.state, 't'), toast.params)}</b><span>{t(stateKey(toast.state, 'b'), toast.params)}</span></div>
      {toast.undo && <button type="button" onClick={() => { toast.undo!(); closeToast(); }}>{t('act.undo')}</button>}
      {toast.action && <button type="button" onClick={() => { toast.action!(); closeToast(); }}>{label in en ? t(label) : t('act.open')}</button>}
    </div>
  );
}
export function BannerHost() {
  const t = useT();
  const id = useApp((s) => s.banner);
  if (!id) return null;
  return <div className="banner"><Icon name={STATES[id][2]} /><p><b>{t(stateKey(id, 't'))}.</b> <span>{t(stateKey(id, 'b'))}</span></p></div>;
}

/** Picks: a segmented control for two or three short choices, chips for more. */
export function Picks<T extends string | number>({ label, value, options, onPick }: { label: string; value: T; options: { v: T; label: string }[]; onPick: (v: T) => void }) {
  return <div className={`picks ${options.length <= 3 ? 'seg' : ''}`} role="group" aria-label={label}>{options.map((o) => <button key={o.v} type="button" className="pick" aria-pressed={o.v === value} onClick={() => onPick(o.v)}>{o.label}</button>)}</div>;
}
/** A cloth-bound book: spine, a pressed frame, the title, and page edges showing on the right. */
export const Cover = ({ title, author, cloth, big, mid }: { title: string; author?: string; cloth: number; big?: boolean; mid?: boolean }) => (
  <div className={`cover ${big ? 'big' : mid ? 'mid' : ''}`} data-c={cloth} aria-hidden="true">
    {(big || mid) && <><b>{title}</b>{author && <i>{author}</i>}</>}
  </div>
);

/** Moves the focus to a screen's main control when it opens, so a screen reader starts in the right place. */
export function useMainFocus<T extends HTMLElement>(dep: unknown = 0) {
  const ref = useRef<T>(null);
  useEffect(() => { ref.current?.focus({ preventScroll: true }); }, [dep]);
  return ref;
}
