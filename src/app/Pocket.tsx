import { useEffect, useRef, useState } from 'react';
import { useT } from './store';
import { usePlayer } from '../engine/player';
import { usePocket } from '../engine/pocket';
import { leavePocket, useTalk } from '../engine/talk';
import { InkLine } from '../ui/kit';
import { Icon } from '../ui/icons';

const HOLD = 2000;

/**
 * The screen while the phone is in a pocket: nearly black, and deaf to touches, so cloth can't press
 * anything. The earphone button does the work. Holding anywhere for two seconds leaves.
 */
export function PocketScreen() {
  const t = useT();
  const on = usePocket((p) => p.on);
  const awake = usePocket((p) => p.awake);
  const { book, ch, status } = usePlayer();
  const phase = useTalk((p) => p.phase);
  const [held, setHeld] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!on) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); void leavePocket(); } };
    addEventListener('keydown', key);
    return () => removeEventListener('keydown', key);
  }, [on]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  if (!on || !book) return null;
  const listening = phase === 'listening' || phase === 'hearing';
  const word = listening ? 'pk.listening' : phase === 'thinking' ? 'pk.thinking' : phase === 'speaking' ? 'pk.speaking' : status === 'playing' || status === 'loading' ? 'pk.reading' : 'pk.paused';
  const down = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setHeld(true);
    timer.current = setTimeout(() => { setHeld(false); void leavePocket(); }, HOLD);
  };
  const up = (e: React.PointerEvent) => { e.stopPropagation(); if (timer.current) clearTimeout(timer.current); timer.current = null; setHeld(false); };

  return (
    <div className="pocket" role="dialog" aria-modal="true" aria-label={t('pk.title')} onPointerDown={down} onPointerUp={up} onPointerCancel={up} onPointerLeave={up}
      onClick={(e) => e.stopPropagation()} onContextMenu={(e) => e.preventDefault()}>
      <div className="pocket-mid">
        <Icon name="headphones" className="pocket-mark" />
        <p className="pocket-state" aria-live="polite">{t(word)}</p>
        <div className="pocket-line" aria-hidden="true">{listening ? <InkLine mode="voice" /> : phase === 'thinking' ? <InkLine mode="think" /> : null}</div>
        <p className="pocket-book" lang={book.lang.slice(0, 2)}>{book.title}{book.chapters[ch]?.title && <small>{book.chapters[ch].title}</small>}</p>
      </div>
      <ul className="pocket-how">
        <li><b>1×</b>{t('pk.once')}</li>
        <li><b>2×</b>{t('pk.twice')}</li>
        {!awake && <li className="pocket-warn">{t('pk.keepOn')}</li>}
      </ul>
      <p className={`pocket-hold ${held ? 'on' : ''}`}><span className="pocket-ring" aria-hidden="true" />{t('pk.hold')}</p>
      {/* For screen readers only; too small for a pocket to press. */}
      <button type="button" className="sr" onClick={() => void leavePocket()}>{t('pk.leave')}</button>
    </div>
  );
}
