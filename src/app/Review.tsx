import { useEffect } from 'react';
import { db } from '../db/db';
import { useLiveQuery } from '../db/live';
import { go, t as tr, useApp, useT } from './store';
import { begin, finishSpeaking, handsFree, standBy, takeTaps, useTalk } from '../engine/talk';
import * as player from '../engine/player';
import { answerCard, dueCards, grade, myCards, nextCard, reveal, startReview, useReview } from '../memory/review';
import { Buttons, Empty, InkLine, StateNote } from '../ui/kit';
import { Icon } from '../ui/icons';

export function Review() {
  const t = useT();
  const pid = useApp((s) => s.profile!.id);
  const { phase, cards, i, said, mark, days, right } = useReview();
  const { phase: talking, problem } = useTalk();
  const all = useLiveQuery(() => myCards(pid), [pid]);
  const books = useLiveQuery(() => db.books.where('profileId').equals(pid).toArray().then((b) => new Map(b.map((x) => [x.id, x.title]))), [pid]);

  useEffect(() => {
    player.pause();
    useReview.setState({ phase: 'idle', cards: [] });
    const release = takeTaps(() => { const { phase: p } = useReview.getState(); if (p === 'hearing') finishSpeaking(); else if (p === 'asking' || p === 'self') void answerCard(); else if (p === 'shown') void nextCard(); });
    void dueCards(pid).then((d) => { if (!handsFree()) return; if (d.length) void startReview(); else { release(); void standBy(`${tr('st.caughtUp.t')}. ${tr('st.caughtUp.b')}`); } });
    return () => { release(); begin(); };
  }, [pid]);

  if (!all) return null;
  const due = all.filter((c) => !c.done && c.due <= Date.now());
  const later = all.filter((c) => !c.done && c.due > Date.now()).sort((a, b) => a.due - b.due);
  const when = (d: number) => new Date(d).toLocaleDateString(document.documentElement.lang === 'hi' ? 'hi-IN' : 'en-IN', { weekday: 'long', day: 'numeric', month: 'long' });
  const c = cards[i];

  if (phase === 'idle' || (phase !== 'done' && !c)) return (
    <div className="sheetpage">
      <header className="pagehead"><h1>{t('rev.title')}</h1></header>
      {due.length ? <StateNote id="reviewDue" params={{ n: due.length }} act={() => void startReview()} boxed /> : <Empty id="caughtUp" acts={[{ label: t('nav.library'), onClick: () => go({ at: 'library' }) }]} />}
      {later.length > 0 && <section className="section"><h2>{t('rev.coming')}</h2><ul className="rows">{later.slice(0, 12).map((x) => <li key={x.id} className="row"><span><b lang={x.lang.slice(0, 2)} className="serif">{x.question}</b><small>{when(x.due)}{books?.get(x.bookId) ? `. ${t('rev.from', { book: books.get(x.bookId)! })}` : ''}</small></span></li>)}</ul></section>}
    </div>
  );
  if (phase === 'done') return <div className="sheetpage"><header className="pagehead"><h1>{t('rev.doneTitle')}</h1></header><div className="empty"><Icon name="check" /><p>{t('rev.doneBody', { n: right })}</p><Buttons acts={[{ label: t('nav.library'), onClick: () => go({ at: 'library' }), main: true }]} /></div></div>;

  const listening = talking === 'listening' || talking === 'hearing';
  return (
    <div className="focuspage" style={{ minHeight: 'calc(100dvh - 6rem)' }}>
      <header><button type="button" className="iconbtn" aria-label={t('act.back')} onClick={() => { begin(); useReview.setState({ phase: 'idle' }); }}><Icon name="back" /></button><p>{t('rev.of', { n: i + 1, total: cards.length })}{books?.get(c.bookId) ? `. ${t('rev.from', { book: books.get(c.bookId)! })}` : ''}</p></header>
      <div className="mid">
        <h1 className="q" lang={c.lang.slice(0, 2)}>{c.question}</h1>
        {said && <p className="said">“{said}”</p>}
        {phase === 'shown' && mark && <div className={`note ${mark === 'yes' ? 'good' : mark === 'partly' ? 'warn' : 'bad'}`} role="status"><Icon name={mark === 'yes' ? 'check' : 'pencil'} /><b>{t(mark === 'yes' ? 'rev.right' : mark === 'partly' ? 'rev.part' : 'rev.wrong')}</b><p>{days === null ? t('rev.learned') : days <= 1 ? t('rev.backTomorrow') : t('rev.backIn', { n: days })}</p></div>}
        {(phase === 'shown' || phase === 'self') && <p className="passage" lang={c.lang.slice(0, 2)}>{c.passage}</p>}
      </div>
      <div className="foot">
        {listening ? <InkLine mode="voice" /> : phase === 'judging' || talking === 'thinking' ? <InkLine mode="think" /> : problem && phase === 'self' ? <StateNote id={problem} /> : null}
        {(phase === 'asking' || phase === 'hearing' || phase === 'judging') && <><button type="button" className="btn main" disabled={phase === 'judging'} onClick={() => (listening ? finishSpeaking() : void answerCard())}><Icon name="mic" />{listening ? t('act.done') : t('rev.answer')}</button><button type="button" className="btn" onClick={() => void reveal()}>{t('rev.show')}</button></>}
        {phase === 'self' && <><p className="quiet">{t('rev.self')}</p><Buttons acts={[{ label: t('rev.knew'), onClick: () => void grade('yes', undefined, true), main: true }, { label: t('rev.half'), onClick: () => void grade('partly', undefined, true) }, { label: t('rev.forgot'), onClick: () => void grade('no', undefined, true) }]} /></>}
        {phase === 'shown' && <button type="button" className="btn main" autoFocus onClick={() => void nextCard()}>{t('rev.next')}</button>}
      </div>
    </div>
  );
}
