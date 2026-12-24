import { useEffect, useState } from 'react';
import { confirm, go, useT } from './store';
import { begin, finishSpeaking, takeTaps, useTalk } from '../engine/talk';
import { openBook } from '../engine/player';
import { onward, tellBack, tellBackTyped, useTell } from '../memory/tellback';
import { Buttons, InkLine, StateNote } from '../ui/kit';
import { Icon } from '../ui/icons';

export function Tell({ id }: { id: string }) {
  const t = useT();
  const { phase, said, points, chapter } = useTell();
  const { phase: talking, problem } = useTalk();
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');

  useEffect(() => {
    const release = takeTaps(() => { const p = useTell.getState().phase; if (p === 'speaking') finishSpeaking(); else if (p === 'result') void onward(); else if (p !== 'judging') void tellBack(); });
    void openBook(id).then((ok) => (ok ? tellBack() : go({ at: 'library' })));
    return () => { release(); begin(); };
  }, [id]);

  const leave = async () => { if ((phase === 'speaking' && talking === 'hearing') || (typing && text)) { if (!(await confirm('stopTell'))) return; } begin(); go({ at: 'read', id }); };
  const listening = talking === 'listening' || talking === 'hearing';
  const covered = points.filter((p) => p.mark === 'covered').length;
  const label = { covered: 'tb.coveredPlain', partly: 'tb.partly', missed: 'tb.missed' } as const;
  return (
    <main className="focuspage">
      <header><button type="button" className="iconbtn" aria-label={t('act.back')} onClick={() => void leave()}><Icon name="back" /></button><p>{chapter || t('tb.title')}</p></header>
      <div className="mid">
        {phase === 'result' ? (
          <>
            <h1 className="score" tabIndex={-1} ref={(e) => { e?.focus({ preventScroll: true }); }}>{t('tb.score', { n: covered, total: points.length })}</h1>
            <ul className="points">{points.map((p) => (
              <li key={p.point} className={p.mark}><Icon name={p.mark === 'covered' ? 'check' : p.mark === 'partly' ? 'pencil' : 'again'} /><b lang={p.lang.slice(0, 2)}>{p.point}</b><span /><small>{p.quote ? <>{t('tb.covered')} <q>{p.quote}</q></> : t(label[p.mark])}</small></li>))}
            </ul>
            {points.some((p) => p.mark === 'missed') && <p className="quiet" style={{ marginTop: '1rem' }}>{t('tb.later')}</p>}
            {said && <details style={{ marginTop: '1rem' }}><summary style={{ minHeight: 48, display: 'flex', alignItems: 'center', cursor: 'pointer' }}>{t('tb.yours')}</summary><p className="said" style={{ marginTop: 0 }}>{said}</p></details>}
          </>
        ) : (
          <>
            <h1 className="q">{t('tb.ask')}</h1>
            <p className="quiet" style={{ marginTop: '1rem' }}>{phase === 'judging' ? t('tb.judge') : t('tb.speak')}</p>
            {said && phase === 'judging' && <p className="said">“{said}”</p>}
            {phase === 'problem' && problem && <StateNote id={problem} act={problem === 'micBlocked' || problem === 'busy' ? () => void tellBack() : undefined} />}
            {phase === 'silent' && <StateNote id="heardNothing" />}
            {typing && <form style={{ marginTop: '1.5rem' }} onSubmit={(e) => { e.preventDefault(); setTyping(false); void tellBackTyped(text); }}><textarea className="input" rows={6} autoFocus value={text} onChange={(e) => setText(e.target.value)} aria-label={t('tb.ask')} /><div className="btns" style={{ marginTop: 12 }}><button type="submit" className="btn main" disabled={!text.trim()}>{t('tb.finish')}</button></div></form>}
          </>
        )}
      </div>
      <div className="foot">
        {phase === 'result' ? <Buttons acts={[{ label: t('tb.onward'), onClick: () => void onward(), main: true }, { label: t('tb.again'), onClick: () => void tellBack() }]} /> : typing ? null : (
          <>
            {listening ? <InkLine mode="voice" /> : phase === 'judging' || talking === 'thinking' ? <InkLine mode="think" /> : null}
            <button type="button" className="btn main" disabled={phase === 'judging'} onClick={() => (listening ? finishSpeaking() : void tellBack())}><Icon name={listening ? 'check' : 'mic'} />{listening ? t('tb.finish') : phase === 'asking' ? t('tb.title') : t('tb.again')}</button>
            {phase !== 'judging' && <button type="button" className="btn plain" onClick={() => { begin(); setTyping(true); }}>{t('act.type')}</button>}
          </>
        )}
      </div>
    </main>
  );
}
