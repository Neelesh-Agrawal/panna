import { useEffect, useRef, useState } from 'react';
import { db, deleteBook, habit, type Book } from '../db/db';
import { useLiveQuery } from '../db/live';
import { LANGS, LANG_SELF, type Lang } from '../books/lang';
import { ImportError } from '../books/errors';
import { appLang, confirm, go, install, promptLang, stateText, t as tr, timesHeard, toast, useApp, useInstall, useT, announce } from './store';
import { Avatar, ReadersSheet } from './Readers';
import { handsFree, openAndRead, say, standBy } from '../engine/talk';
import * as player from '../engine/player';
import { dueCards } from '../memory/review';
import type { StateId } from '../strings/states';
import { Cover, Empty, Sheet, StateNote } from '../ui/kit';
import { Icon } from '../ui/icons';

const minutes = (chars: number, rate: number) => Math.max(1, Math.round(chars / 14 / 60 / rate));
export function progress(b: Book): number {
  const all = b.chapters.reduce((n, c) => n + c.count, 0), done = b.chapters.slice(0, b.place.ch).reduce((n, c) => n + c.count, 0) + b.place.s;
  return b.finished ? 1 : all ? done / all : 0;
}
const charsLeft = (b: Book) => { const c = b.chapters[b.place.ch]; return b.chapters.slice(b.place.ch + 1).reduce((n, x) => n + x.chars, 0) + (c ? c.chars * (1 - b.place.s / Math.max(1, c.count)) : 0); };

type Importing = { at: 'busy'; done: number; total: number; scan: boolean } | { at: 'lang'; pages: number; answer: (l: Lang | null) => void } | { at: 'failed'; state: StateId } | { at: 'added'; book: Book };

export function Library() {
  const t = useT();
  const profile = useApp((s) => s.profile)!;
  const rate = profile.settings.rate;
  const books = useLiveQuery(() => db.books.where('profileId').equals(profile.id).toArray().then((b) => b.sort((x, y) => y.openedAt - x.openedAt)), [profile.id]);
  const day = useLiveQuery(() => habit(profile.id), [profile.id]);
  const due = useLiveQuery(() => dueCards(profile.id).then((c) => c.length), [profile.id]) ?? 0;
  const [find, setFind] = useState('');
  const [adding, setAdding] = useState<Importing | null>(null);
  const [over, setOver] = useState(false);
  const [readers, setReaders] = useState(false);
  const offer = useInstall((x) => x.offer);
  const installed = useInstall((x) => x.installed);
  const input = useRef<HTMLInputElement>(null);
  const stop = useRef<AbortController | null>(null);

  // Listen only: say where we are, offer what is due, then keep listening.
  const loaded = books !== undefined;
  useEffect(() => {
    player.pause();
    if (!loaded) return;
    void (async () => {
      const n = (await dueCards(profile.id)).length;
      if (!handsFree()) { if (n) announce(tr('rev.due', { n })); return; }
      if (n) return standBy(tr('rev.dueSay', { n }), () => go({ at: 'review' }));
      const count = await db.books.where('profileId').equals(profile.id).count();
      await standBy(!count ? tr('lib.sayFirst') : timesHeard('library') < 2 ? tr('lib.say') : tr('lib.sayShort'));
    })();
    // Speaks once when the screen opens, not every time a book changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded, profile.id]);

  async function add(file: File | undefined) {
    if (!file) return;
    const ctl = (stop.current = new AbortController());
    setAdding({ at: 'busy', done: 0, total: 0, scan: false });
    let scan = false;
    if (handsFree()) void say(stateText('importing'), promptLang());
    try {
      const { addFile } = await import('../books/add');
      const book = await addFile(file, {
        signal: ctl.signal, progress: (done, total) => setAdding({ at: 'busy', done, total, scan }),
        askScan: (pages) => new Promise((resolve) => setAdding({ at: 'lang', pages, answer: (l) => { scan = true; setAdding(l ? { at: 'busy', done: 0, total: pages, scan } : null); resolve(l); } })),
      });
      setAdding({ at: 'added', book });
      const params = { n: book.chapters.length, m: minutes(book.chapters.reduce((x, c) => x + c.chars, 0), rate) };
      if (handsFree()) { setAdding(null); if (await say(stateText('bookAdded', params), promptLang())) await openAndRead(book.id); } else announce(stateText('bookAdded', params));
    } catch (e) {
      if (ctl.signal.aborted || (e as Error).name === 'AbortError') return setAdding(null);
      if (!(e instanceof ImportError)) console.error(e);
      const state = e instanceof ImportError ? e.state : 'fileBroken';
      setAdding({ at: 'failed', state });
      if (handsFree()) void standBy(stateText(state)); else announce(stateText(state));
    }
  }
  const cancelAdd = () => { stop.current?.abort(); setAdding(null); };
  const choose = () => input.current?.click();
  const sample = async (which: 'en' | 'hi') => { const { addSample } = await import('../books/add'); await openAndRead(await addSample(which)); };
  const remove = async (b: Book) => { if (await confirm('deleteBook', { title: b.title })) { await deleteBook(b.id); toast('removed', { quiet: false }); useApp.setState({ toast: null }); } };

  if (!books) return null;
  const now = books[0];
  const shown = books.filter((b) => `${b.title} ${b.author ?? ''}`.toLowerCase().includes(find.trim().toLowerCase()));
  const place = (b: Book) => (b.finished ? t('lib.finished') : progress(b) === 0 ? t('lib.new') : `${t('lib.chapterOf', { n: b.place.ch + 1, total: b.chapters.length })}, ${t('lib.left', { n: minutes(charsLeft(b), rate) })}`);

  const hour = new Date().getHours();
  const hello = t(hour < 12 ? 'lib.hello.morning' : hour < 17 ? 'lib.hello.afternoon' : 'lib.hello.evening');
  const sampleRow = (which: 'en' | 'hi', title: string, key: 'lib.sampleEn' | 'lib.sampleHi', cloth: number, lang: string) => (
    <li><button type="button" className="item" onClick={() => void sample(which)}><Cover title={title} cloth={cloth} /><span><b lang={lang}>{title}</b><small>{t(key, { title: '' }).replace(/^[,\s]+/, '')}</small></span><Icon name="play" /></button></li>
  );

  const samplesBlock = (!books.some((b) => b.source === 'sample' && b.lang === 'en-IN') || !books.some((b) => b.source === 'sample' && b.lang === 'hi-IN')) && <>
          {books.length > 0 && <h3 className="sectitle sub">{t('lib.sample')}</h3>}
          <ul className="cardlist">
            {!books.some((b) => b.source === 'sample' && b.lang === 'en-IN') && sampleRow('en', 'The Brass Lamp', 'lib.sampleEn', 1, 'en')}
            {!books.some((b) => b.source === 'sample' && b.lang === 'hi-IN') && sampleRow('hi', 'पौधों की रसोई', 'lib.sampleHi', 3, 'hi')}
          </ul>
        </>;

  return (
    <div className="sheetpage home" onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={(e) => { e.preventDefault(); setOver(false); void add(e.dataTransfer.files[0]); }}>
      <header className="apphead">
        <div className="hello">
          <h1 className="wordmark" aria-label={t('lib.title')}><span lang="hi">पन्ना</span></h1>
          <p>{hello}{day && day.minutes > 0 && <> · {t('lib.today', { n: day.minutes })}</>}</p>
        </div>
        <button type="button" className="whochip" onClick={() => setReaders(true)} aria-label={`${profile.name}. ${t('lib.switch')}`}>
          <Avatar p={profile} /><span><b>{profile.name}</b><small>{t('lib.switch')}</small></span>
        </button>
      </header>
      <input ref={input} type="file" hidden accept=".pdf,.epub,application/pdf,application/epub+zip" onChange={(e) => { void add(e.target.files?.[0]); e.target.value = ''; }} />

      {due > 0 && <div style={{ marginBottom: '1.25rem' }}><StateNote id="reviewDue" params={{ n: due }} act={() => go({ at: 'review' })} boxed /></div>}

      {now && (
        <section className="card now" aria-label={t('lib.continue')}>
          <Cover big title={now.title} author={now.author} cloth={now.cloth} />
          <div className="nowtext">
            <p className="eyebrow">{progress(now) > 0 ? t('rd.current') : t('lib.new')}</p>
            <h2 lang={now.lang.slice(0, 2)}>{now.title}</h2>
            {now.chapters[now.place.ch]?.title && now.chapters[now.place.ch].title !== now.title && <p className="meta" lang={now.lang.slice(0, 2)}>{now.chapters[now.place.ch].title}</p>}
            <div className="bar" aria-hidden="true"><i style={{ width: `${Math.max(2, progress(now) * 100)}%` }} /></div>
            {progress(now) > 0 && <p className="meta small">{place(now)}</p>}
          </div>
          {books.length === 1 && <button type="button" className="iconbtn del" onClick={() => void remove(now)} aria-label={t('lib.delete', { title: now.title })}><Icon name="trash" /></button>}
          <button type="button" className="btn main wide" onClick={() => void openAndRead(now.id)}><Icon name="play" />{progress(now) > 0 ? t('lib.continue') : t('imp.open')}</button>
        </section>
      )}

      {!books.length && <Empty id="noBooks" />}

      {books.length > 1 && (
        <section className="section">
          <h2 className="sectitle">{t('lib.title')}</h2>
          {books.length > 6 && <input className="input search" type="search" placeholder={t('lib.search')} aria-label={t('lib.search')} value={find} onChange={(e) => setFind(e.target.value)} />}
          {shown.length ? (
            <ul className="shelf">{shown.map((b) => (
              <li key={b.id}>
                <button type="button" className="tile" onClick={() => void openAndRead(b.id)} aria-label={`${t('lib.openBook', { title: b.title })}. ${place(b)}`}>
                  <Cover mid title={b.title} author={b.author} cloth={b.cloth} />
                  <b lang={b.lang.slice(0, 2)}>{b.title}</b>
                  <span className="bar" aria-hidden="true"><i style={{ width: `${Math.max(2, progress(b) * 100)}%` }} /></span>
                  <small>{b.finished ? t('lib.finished') : t('lib.percent', { n: Math.round(progress(b) * 100) })}</small>
                </button>
                <button type="button" className="iconbtn del" onClick={() => void remove(b)} aria-label={t('lib.delete', { title: b.title })}><Icon name="trash" /></button>
              </li>))}
            </ul>
          ) : <Empty id="noResults" />}
        </section>
      )}

      <section className={`section addzone ${over ? 'over' : ''}`}>
        <h2 className="sectitle">{over ? t('lib.drop') : books.length ? t('lib.add') : t('lib.sample')}</h2>
        {!books.length && <>{samplesBlock}<h3 className="sectitle sub">{t('lib.add')}</h3></>}
        <div className="addtiles">
          <button type="button" className="card addtile" onClick={choose}><span className="disc"><Icon name="file" /></span><b>{t('lib.addFile')}</b><small>{t('lib.fileSub')}</small></button>
          <button type="button" className="card addtile" onClick={() => go({ at: 'scan' })}><span className="disc"><Icon name="camera" /></span><b>{t('lib.scan')}</b><small>{t('lib.scanSub')}</small></button>
        </div>
        {books.length > 0 && samplesBlock}
      </section>

      <section className="section">
        <ul className="cardlist">
          {!installed && offer && <li><button type="button" className="item" onClick={() => void install()}><span className="disc"><Icon name="download" /></span><span><b>{t('lib.install')}</b><small>{t('lib.installSub')}</small></span><Icon name="right" /></button></li>}
          <li><button type="button" className="item" onClick={() => go({ at: 'help' })}><span className="disc"><Icon name="question" /></span><span><b>{t('lib.helpCard')}</b><small>{t('lib.helpCardSub')}</small></span><Icon name="right" /></button></li>
        </ul>
      </section>
      {readers && <ReadersSheet onClose={() => setReaders(false)} />}

      {adding?.at === 'lang' && (
        <Sheet box title={t('imp.lang')} onClose={() => adding.answer(null)}>
          <p>{t('imp.langBody')}</p>
          {adding.pages > 40 && <StateNote id="longBook" params={{ n: adding.pages, m: Math.ceil(adding.pages / 2) }} />}
          <ScanLang onPick={adding.answer} label={adding.pages > 40 ? t('st.longBook.a') : t('act.continue')} />
        </Sheet>
      )}
      {adding && adding.at !== 'lang' && (
        <Sheet title={adding.at === 'added' ? adding.book.title : t('lib.add')} onClose={cancelAdd}>
          {adding.at === 'busy' && <StateNote id={adding.scan ? 'readingScan' : 'importing'} live more={[{ label: t('act.cancel'), onClick: cancelAdd }]}>{adding.total > 0 && <p>{t('imp.page', { n: adding.done, total: adding.total })}</p>}</StateNote>}
          {adding.at === 'failed' && <StateNote id={adding.state} act={() => { setAdding(null); choose(); }} more={[{ label: t('act.close'), onClick: () => setAdding(null) }]} />}
          {adding.at === 'added' && <>
            <StateNote id="bookAdded" params={{ n: adding.book.chapters.length, m: minutes(adding.book.chapters.reduce((x, c) => x + c.chars, 0), rate) }} />
            {adding.book.oneChapter && <StateNote id="noChapters" />}
            <div className="btns" style={{ marginTop: '1rem' }}><button type="button" className="btn main" onClick={() => { setAdding(null); void openAndRead(adding.book.id); }}><Icon name="play" />{t('imp.open')}</button></div>
          </>}
        </Sheet>
      )}
    </div>
  );
}

function ScanLang({ onPick, label }: { onPick: (l: Lang) => void; label: string }) {
  const t = useT();
  const [l, set] = useState<Lang>(appLang());
  return <><label className="field" style={{ marginTop: '1rem' }}><span>{t('scan.lang')}</span><select value={l} onChange={(e) => set(e.target.value as Lang)}>{LANGS.map((x) => <option key={x} value={x}>{LANG_SELF[x]}</option>)}</select></label><div className="btns"><button type="button" className="btn main" onClick={() => onPick(l)}>{label}</button></div></>;
}
