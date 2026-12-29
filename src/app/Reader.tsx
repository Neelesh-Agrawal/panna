import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { db, type Note } from '../db/db';
import { useLiveQuery } from '../db/live';
import { LANGS, LANG_SELF, type Lang } from '../books/lang';
import type { Sentence } from '../books/chapters';
import { findNumber } from '../books/numbers';
import { isChapterHeading } from '../books/chapters';
import { go, toast, useApp, useT } from './store';
import { SPEEDS } from '../profiles/presets';
import * as player from '../engine/player';
import { usePlayer } from '../engine/player';
import { askRecap, cancel, enterPocket, interrupt, typed, useTalk } from '../engine/talk';
import { pocketOff } from '../engine/pocket';
import { PocketScreen } from './Pocket';
import { saveHere, unsave } from '../memory/keep';
import { InkLine, Picks, Sheet, StateNote, useMainFocus } from '../ui/kit';
import { SayList } from './Help';
import { Icon } from '../ui/icons';

const two = (l: Lang) => l.slice(0, 2);

/** A paragraph redraws only when the reading line is inside it, so long chapters stay smooth. */
const Para = memo(function Para({ list, first, now, seconds, words, into, bookLang, kept, notes, onNote }: {
  list: Sentence[]; first: number; now: number; seconds: number; words: Record<string, string>; into: Lang | null; bookLang: Lang; kept: string; notes: string; onNote: (sid: string) => void;
}) {
  const t = useT();
  return (
    <p>{list.map((x, i) => {
      const at = first + i, here = at === now;
      return (
        <span key={x.id}>
          {kept.includes(`|${x.id}|`) && <span className="kept" title={t('pl.saved')} />}
          <span data-i={at} lang={two((words[x.id] && into) || bookLang)} aria-current={here || undefined} className={`sen ${here ? 'here' : ''} ${here && seconds ? 'moving' : ''}`} style={here ? ({ '--secs': `${seconds}s` } as React.CSSProperties) : undefined}>{words[x.id] ?? x.t}</span>
          {notes.includes(`|${x.id}|`) && <button type="button" className="pencil" aria-label={t('pl.margin')} onClick={(e) => { e.stopPropagation(); onNote(x.id); }}><Icon name="pencil" /></button>}{' '}
        </span>
      );
    })}</p>
  );
});

export function Reader({ id }: { id: string }) {
  const t = useT();
  const profile = useApp((s) => s.profile)!;
  const { book, ch, s, list, status, seconds, into, words, problem, sleepAt, dogEar } = usePlayer();
  const talk = useTalk();
  const [sheet, setSheet] = useState<'chapters' | 'more' | 'speed' | 'type' | 'say' | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [gone, setGone] = useState(false);
  const scroller = useRef<HTMLDivElement>(null);
  const wandered = useRef(0);
  const main = useMainFocus<HTMLButtonElement>(book?.id);

  useEffect(() => {
    void player.openBook(id).then((ok) => { if (!ok && usePlayer.getState().book?.id !== id) setGone(true); });
    return () => { cancel(); pocketOff(); player.pause(); };
  }, [id]);

  const kept = useLiveQuery(() => db.saved.where('bookId').equals(id).filter((x) => x.ch === ch).toArray(), [id, ch]);
  const notes = useLiveQuery(() => db.notes.where('bookId').equals(id).filter((x) => x.ch === ch).toArray(), [id, ch]);
  const paras = useMemo(() => {
    const out: { first: number; list: Sentence[] }[] = [];
    list.forEach((x, i) => { const last = out.at(-1); if (last && last.list[0].p === x.p) last.list.push(x); else out.push({ first: i, list: [x] }); });
    return out;
  }, [list]);

  // Keep the reading line in the middle, unless the reader has scrolled away to look at something.
  useEffect(() => {
    if (Date.now() - wandered.current < 4000) return;
    const box = scroller.current;
    const el = box?.querySelector<HTMLElement>(`[data-i="${s}"]`);
    if (!box || !el) return;
    if (s === 0) return void box.scrollTo({ top: 0 });
    const r = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    if (r.top > b.top + b.height * 0.2 && r.bottom < b.top + b.height * 0.7) return;
    box.scrollTo({ top: box.scrollTop + r.top - b.top - b.height * 0.35, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }, [s, ch, list]);

  if (gone) return <main className="sheetpage"><StateNote id="fileBroken" act={() => go({ at: 'library' })} /></main>;
  if (!book || book.id !== id) return <main className="reader" aria-busy="true" />;

  const lang = into ?? book.lang;
  const title = book.chapters[ch]?.title ?? '';
  const num = isChapterHeading(title) ? findNumber(title) : null;
  const name = num !== null ? title.replace(/^[^:.–—]*[:.–—]\s*/, '') : title;
  const reading = status === 'playing' || status === 'loading';
  const here = kept?.find((x) => x.sid === list[s]?.id || (x.s <= s && list[s] && x.text.includes(list[s].t)));
  const talking = talk.phase !== 'idle';
  const listening = talk.phase === 'listening' || talk.phase === 'hearing';
  const all = list.length;

  const tapPage = (e: React.MouseEvent) => {
    if (getSelection()?.toString()) return;
    if (reading || talking || profile.kind === 'listen') return interrupt();
    const i = (e.target as HTMLElement).closest<HTMLElement>('[data-i]')?.dataset.i;
    if (i !== undefined) player.goSentence(Number(i), true);
  };
  const save = async () => { if (here) { await unsave(here); toast('removed', { undo: () => void db.saved.put(here) }); } else { await saveHere(); } };
  const status_ = listening ? <InkLine mode="voice" /> : talk.phase === 'thinking' || (status === 'loading' && !talking) ? <InkLine mode="think" />
    : talk.phase === 'speaking' ? <span>{talk.caption.length > 110 ? `${talk.caption.slice(0, 108)}…` : talk.caption}</span>
    : talk.said && !reading ? <span>{t('talk.heard')}: “{talk.said}”</span>
    : <><span>{title && title !== book.title ? title : t('lib.chapterOf', { n: ch + 1, total: book.chapters.length })}</span><span className="keys">{t('pl.keys')}</span></>;
  const showSay = () => setSheet('say');
  const noteOpen: Note | undefined = notes?.find((x) => list[x.s]?.id === open);
  const answer = noteOpen ? { asked: noteOpen.asked, text: noteOpen.answer, lang: noteOpen.lang } : talk.answer;

  return (
    <div className={`reader ${status === 'paused' ? 'held' : ''}`}>
      <header>
        <button type="button" className="iconbtn" aria-label={t('nav.library')} onClick={() => go({ at: 'library' })}><Icon name="back" /></button>
        <p lang={two(book.lang)}>{book.title}<small>{into ? t('pl.nowIn', { lang: LANG_SELF[into] }) : book.author}</small></p>
        <button type="button" className="iconbtn" aria-label={t('pl.help')} onClick={() => setSheet('say')}><Icon name="question" /></button>
      </header>

      <nav className="rail" aria-label={t('pl.chapters')}><Contents /></nav>

      <div ref={scroller} className={`scroller ${reading ? '' : 'paused'}`} onClick={tapPage} onWheel={() => { wandered.current = Date.now(); }} onTouchMove={() => { wandered.current = Date.now(); }}>
        <div className="spread">
          <article className="page" lang={two(lang)} aria-label={t('pl.page')}>
            {dogEar && <span className="dogear" aria-hidden="true" />}
            {num !== null && <span className="numeral" aria-hidden="true">{num}</span>}
            {(name || title) && <h1><span className={num !== null ? 'sr' : ''}>{num !== null ? title : ''}</span><span aria-hidden={num !== null}>{name || title}</span></h1>}
            {dogEar && status === 'paused' && s > 0 && (
              <div className="whereto note" onClick={(e) => e.stopPropagation()}><Icon name="page" /><b>{t('pl.recap')}</b><div className="btns"><button type="button" className="btn" onClick={() => { usePlayer.setState({ dogEar: false }); void askRecap(); }}>{t('act.start')}</button><button type="button" className="btn plain" onClick={() => { usePlayer.setState({ dogEar: false }); void player.play(); }}>{t('lib.continue')}</button></div></div>
            )}
            {paras.map((p) => {
              const inside = s >= p.first && s < p.first + p.list.length;
              const ids = (rows: { s: number }[] | undefined) => `|${(rows ?? []).map((r) => list[r.s]?.id).filter((x) => p.list.some((y) => y.id === x)).join('|')}|`;
              return <Para key={p.first} list={p.list} first={p.first} now={inside ? s : -1} seconds={inside && status !== 'loading' ? seconds : 0} words={words} into={into} bookLang={book.lang} kept={ids(kept)} notes={ids(notes)} onNote={setOpen} />;
            })}
            <p className="folio" aria-hidden="true">{ch + 1}</p>
          </article>
          <Margin notes={notes ?? []} list={list} scroller={scroller} />
        </div>
      </div>

      <section className="dock" aria-label={t('pl.controls')}>
        <div className="thread" role="progressbar" aria-label={t('lib.chapterOf', { n: ch + 1, total: book.chapters.length })} aria-valuenow={Math.round(((s + 1) / all) * 100)}><i style={{ width: `${((s + (status.endsWith('End') ? 1 : 0)) / all) * 100}%` }} /></div>
        <DockNote />
        <div className="status" aria-live="off">{status_}</div>
        <div className="trio">
          <button type="button" aria-label={t('pl.prev')} onClick={player.prev}><Icon name="prev" /></button>
          <button type="button" className="playbig" ref={profile.kind === 'listen' ? undefined : main} aria-label={reading ? t('pl.pause') : t('pl.play')} onClick={() => { cancel(); player.toggle(); }}><span><Icon name={reading ? 'pause' : 'play'} /></span></button>
          <button type="button" aria-label={t('pl.next')} onClick={player.next}><Icon name="next" /></button>
        </div>
        <button type="button" className={`talkbar ${listening ? 'on' : ''}`} ref={profile.kind === 'listen' ? main : undefined} onClick={interrupt}>
          <Icon name="mic" /><span><b>{listening ? t('talk.stop') : profile.kind === 'listen' ? t('pl.talkLong') : t('pl.talk')}</b><small>{listening ? t('talk.listening') : t('pl.talkSub')}</small></span>
        </button>
        <div className="tools">
          {profile.kind !== 'listen' && profile.kind !== 'elder' && <button type="button" className={here ? 'saved' : ''} aria-pressed={!!here} onClick={() => void save()}><Icon name="ribbon" />{here ? t('pl.saved') : t('pl.save')}</button>}
          {profile.kind !== 'listen' && profile.kind !== 'elder' && <button type="button" onClick={() => setSheet('speed')}><b>{profile.settings.rate}×</b>{t('pl.speed')}</button>}
          {profile.kind === 'child' && <button type="button" onClick={() => go({ at: 'spell', id })}><Icon name="spell" />{t('sp.letters')}</button>}
          <button type="button" onClick={() => setSheet('chapters')}><Icon name="list" />{t('pl.chapters')}</button>
          {profile.kind !== 'child' && <button type="button" onClick={() => setSheet('more')}><Icon name="more" />{t('act.more')}</button>}
          {profile.kind === 'child' && <button type="button" onClick={showSay}><Icon name="question" />{t('nav.help')}</button>}
        </div>
      </section>

      <PocketScreen />
      {sheet === 'chapters' && <Sheet title={t('pl.chapters')} onClose={() => setSheet(null)}>{book.oneChapter && <StateNote id="noChapters" />}<Contents after={() => setSheet(null)} /></Sheet>}
      {sheet === 'speed' && <Sheet title={t('pl.speed')} onClose={() => setSheet(null)}><Picks label={t('pl.speed')} value={profile.settings.rate} options={[...new Set([...SPEEDS, profile.settings.rate])].sort((a, b) => a - b).map((v) => ({ v, label: `${v}×` }))} onPick={(v) => player.setRate(v)} /></Sheet>}
      {sheet === 'type' && <TypeSheet onClose={() => setSheet(null)} />}
      {sheet === 'say' && (
        <Sheet title={t('say.title')} onClose={() => setSheet(null)}>
          <p className="quiet">{t('say.lead')}</p>
          <SayList />
          <div className="typeline"><span className="quiet">{t('say.type')}</span><button type="button" className="btn plain" onClick={() => setSheet('type')}><Icon name="keyboard" />{t('say.typeBtn')}</button></div>
          <button type="button" className="btn wide" onClick={() => go({ at: 'help' })}><Icon name="question" />{t('help.title')}</button>
        </Sheet>
      )}
      {sheet === 'more' && (
        <Sheet title={t('act.more')} onClose={() => setSheet(null)}>
          <ul className="cardlist">
            <li><button type="button" className="item" onClick={() => { const r = player.isReading(); setSheet(null); void enterPocket(r); }}><span className="disc"><Icon name="headphones" /></span><span><b>{t('pk.row')}</b><small>{t('pl.pocket.b')}</small></span></button></li>
            <li><button type="button" className="item" onClick={() => go({ at: 'voices' })}><span className="disc"><Icon name="mic" /></span><span><b>{t('pl.voices')}</b><small>{t('pl.voices.b')}</small></span></button></li>
            <li><button type="button" className="item" onClick={() => go({ at: 'tell', id })}><span className="disc"><Icon name="pencil" /></span><span><b>{t('pl.tell')}</b><small>{t('pl.tell.b')}</small></span></button></li>
            <li><button type="button" className="item" onClick={() => { setSheet(null); void askRecap(); }}><span className="disc"><Icon name="page" /></span><span><b>{t('pl.recap')}</b><small>{t('pl.recap.b')}</small></span></button></li>
            <li><button type="button" className="item" onClick={player.back15}><span className="disc"><Icon name="again" /></span><span><b>{t('pl.back15')}</b><small>{t('pl.back15.b')}</small></span></button></li>
            {(profile.kind === 'listen' || profile.kind === 'elder') && <><li><button type="button" className="item" onClick={() => void save()}><span className="disc"><Icon name="ribbon" /></span><span><b>{here ? t('pl.saved') : t('pl.save')}</b></span></button></li><li><button type="button" className="item" onClick={() => setSheet('speed')}><span className="disc"><Icon name="speed" /></span><span><b>{t('pl.speed')}</b><small>{profile.settings.rate}×</small></span></button></li></>}
            <li><button type="button" className="item" onClick={() => go({ at: 'spell', id })}><span className="disc"><Icon name="spell" /></span><span><b>{t('pl.spell')}</b><small>{t('pl.spell.b')}</small></span></button></li>
            <li><button type="button" className="item" onClick={showSay}><span className="disc"><Icon name="question" /></span><span><b>{t('pl.help')}</b></span></button></li>
          </ul>
          <h3 className="subhead" style={{ marginTop: '1.5rem' }}>{t('pl.sleep')}</h3>
          <Picks label={t('pl.sleep')} value={sleepAt === null ? 'off' : sleepAt === 'chapter' ? 'chapter' : 'on'} options={[{ v: 'off', label: t('pl.sleepOff') }, ...[10, 20, 30, 60].map((n) => ({ v: `${n}`, label: t('pl.sleepMin', { n }) })), { v: 'chapter', label: t('pl.sleepEnd') }]} onPick={(v) => player.setSleep(v === 'off' ? null : v === 'chapter' ? 'chapter' : Number(v))} />
          {typeof sleepAt === 'number' && <p className="quiet small" style={{ marginTop: 8 }}>{t('pl.sleepSet', { n: Math.max(1, Math.round((sleepAt - Date.now()) / 60000)) })}</p>}
          <label className="field" style={{ marginTop: '1.5rem' }}><span className="subhead">{t('pl.hearIn')}</span>
            <select className="select" value={into ?? ''} onChange={(e) => player.hearIn((e.target.value || null) as Lang | null)}><option value="">{t('pl.original', { lang: LANG_SELF[book.lang] })}</option>{LANGS.filter((l) => l !== book.lang).map((l) => <option key={l} value={l}>{LANG_SELF[l]}</option>)}</select>
          </label>
        </Sheet>
      )}
    </div>
  );

  /** Whatever needs saying right now, just above the controls: an answer, a question or a problem. */
  function DockNote() {
    if (talk.choice) return <Card><StateNote id="didYouMean" params={{ what: talk.choice.what }} more={[{ label: t('act.yes'), onClick: () => talk.choice?.resolve(true), main: true }, { label: t('act.notThat'), onClick: () => talk.choice?.resolve(false) }]} /></Card>;
    if (answer) return <Card inmargin={!noteOpen} onClose={() => { setOpen(null); useTalk.setState({ answer: null }); }}><p className="marginalia" lang={two(answer.lang)}>{answer.asked && <span className="asked">{answer.asked}</span>}{answer.text}</p></Card>;
    if (talk.slow) return <Card><StateNote id="slow" /></Card>;
    const close = () => { useTalk.setState({ problem: null }); usePlayer.setState({ problem: null }); };
    if (talk.problem) return <Card onClose={close}><StateNote id={talk.problem} act={['micBlocked', 'busy'].includes(talk.problem) ? interrupt : undefined} more={['noMic', 'oldBrowser', 'micBlocked', 'notUnderstood'].includes(talk.problem) ? [{ label: t('act.type'), onClick: () => setSheet('type') }] : []} /></Card>;
    if (problem) return <Card onClose={close}><StateNote id={problem} params={{ lang: LANG_SELF[lang] }} act={problem === 'noVoice' ? undefined : () => void player.play()} /></Card>;
    if (status === 'chapterEnd') return <Card><StateNote id="chapterEnd" act={() => go({ at: 'tell', id })} more={[{ label: t('tb.onward'), onClick: () => { cancel(); void player.goChapter(ch + 1, true); } }]} /></Card>;
    if (status === 'bookEnd') return <Card><StateNote id="bookEnd" act={() => go({ at: 'library' })} more={[{ label: t('pl.tell'), onClick: () => go({ at: 'tell', id }) }]} /></Card>;
    return null;
  }
  function Card({ children, onClose, inmargin }: { children: React.ReactNode; onClose?: () => void; inmargin?: boolean }) {
    return <div className={`answer ${inmargin ? 'inmargin' : 'quietnote'}`}><div>{children}</div>{onClose && <button type="button" className="iconbtn" aria-label={t('act.close')} onClick={onClose}><Icon name="close" /></button>}</div>;
  }
  function Contents({ after }: { after?: () => void }) {
    return <ol className="toc">{book!.chapters.map((c, i) => <li key={i}><button type="button" aria-current={i === ch ? 'true' : undefined} onClick={() => { cancel(); void player.goChapter(i); after?.(); }}><span className="n">{i + 1}</span><span lang={two(book!.lang)}>{c.title || t('lib.chapterOf', { n: i + 1, total: book!.chapters.length })}</span></button></li>)}</ol>;
  }
}

function TypeSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const [text, set] = useState('');
  return <Sheet title={t('talk.typeLabel')} onClose={onClose}><p className="quiet small">{t('talk.help')}</p><form className="typing" onSubmit={(e) => { e.preventDefault(); onClose(); void typed(text); }}><input className="input" autoFocus value={text} onChange={(e) => set(e.target.value)} aria-label={t('talk.typeLabel')} enterKeyHint="send" /><button type="submit" className="btn main" disabled={!text.trim()}>{t('act.send')}</button></form></Sheet>;
}

/** Notes sit beside the line they belong to, and move down only to make room for the one above. */
function Margin({ notes, list, scroller }: { notes: Note[]; list: Sentence[]; scroller: React.RefObject<HTMLDivElement | null> }) {
  const t = useT();
  const box = useRef<HTMLElement>(null);
  const [size, setSize] = useState(0);
  const sorted = useMemo(() => [...notes].sort((a, b) => a.s - b.s || a.at - b.at), [notes]);
  useEffect(() => { const o = new ResizeObserver(() => setSize((n) => n + 1)); if (scroller.current) o.observe(scroller.current); return () => o.disconnect(); }, [scroller]);
  useLayoutEffect(() => {
    const m = box.current;
    if (!m || !m.offsetParent) return;
    let free = 0;
    const top = m.getBoundingClientRect().top;
    m.querySelectorAll<HTMLElement>('.marginalia').forEach((el, i) => {
      const line = scroller.current?.querySelector(`[data-i="${sorted[i]?.s}"]`)?.getBoundingClientRect().top;
      const y = Math.max(free, (line ?? top) - top);
      el.style.top = `${y}px`;
      free = y + el.offsetHeight + 20;
    });
    m.style.minHeight = `${free}px`;
  }, [sorted, list, size, scroller]);
  return (
    <aside className="margin" ref={box} aria-label={t('pl.margin')} onClick={(e) => e.stopPropagation()}>
      {sorted.length ? sorted.map((n) => <p key={n.id} className="marginalia" lang={two(n.lang)}>{n.asked && <span className="asked">{n.asked}</span>}{n.answer}</p>) : <p className="hint">{t('pl.marginEmpty')}</p>}
    </aside>
  );
}
