import { useEffect, useState } from 'react';
import { db, type Book, type Saved as Row } from '../db/db';
import { useLiveQuery } from '../db/live';
import { announce, go, t as tr, toast, useApp, useT } from './store';
import { begin, handsFree, hear, live, noteFor, say, standBy, useTalk } from '../engine/talk';
import { InkLine } from '../ui/kit';
import { parseIntent, yesNo } from '../engine/intents';
import * as player from '../engine/player';
import { rememberThis, unsave } from '../memory/keep';
import { Empty } from '../ui/kit';
import { Icon } from '../ui/icons';

async function toPage(x: Row) {
  begin();
  await db.books.update(x.bookId, { place: { ch: x.ch, s: x.s }, finished: false });
  player.close();
  await player.openBook(x.bookId);
  go({ at: 'read', id: x.bookId });
}

export function Saved() {
  const t = useT();
  const pid = useApp((s) => s.profile!.id);
  const [find, setFind] = useState('');
  const [noting, setNoting] = useState<string | null>(null);
  const phase = useTalk((s) => s.phase);
  const data = useLiveQuery(async () => ({
    rows: (await db.saved.where('profileId').equals(pid).toArray()).sort((a, b) => b.at - a.at),
    books: new Map((await db.books.where('profileId').equals(pid).toArray()).map((b) => [b.id, b] as [string, Book])),
    cards: new Set((await db.cards.where('profileId').equals(pid).toArray()).filter((c) => !c.done).map((c) => c.id)),
  }), [pid]);
  const loaded = !!data;

  useEffect(() => {
    player.pause();
    if (!loaded || !handsFree()) return;
    void (async () => {
      const rows = (await db.saved.where('profileId').equals(pid).toArray()).sort((a, b) => b.at - a.at);
      if (!rows.length) return standBy(`${tr('st.nothingSaved.t')}. ${tr('st.nothingSaved.b')}`);
      const n = begin();
      if (!(await say(tr('saved.say', { n: rows.length })))) return;
      const h = await hear({ patience: 20_000 });
      if (!live(n)) return;
      if (h && (yesNo(h.text) || /read|sun|सुन|padh|पढ़/i.test(h.text) || parseIntent(h.text)?.name === 'resume')) for (const x of rows) if (!(await say(x.text, x.lang))) return;
      if (live(n)) go({ at: 'library' });
    })();
    return () => { begin(); };
  }, [loaded, pid]);

  if (!data) return null;
  const q = find.trim().toLowerCase();
  const rows = data.rows.filter((x) => !q || `${x.text} ${x.translation ?? ''} ${x.note ?? ''}`.toLowerCase().includes(q));
  const groups = [...new Set(rows.map((x) => x.bookId))].map((id) => [id, rows.filter((x) => x.bookId === id)] as const);
  return (
    <div className="sheetpage">
      <header className="pagehead"><h1>{t('saved.title')}</h1></header>
      {data.rows.length > 0 && !data.rows.some((x) => x.note) && <p className="quiet small" style={{ marginTop: '0.75rem' }}>{t('sv.noteHint')}</p>}
      {data.rows.length > 5 && <input className="input" type="search" placeholder={t('saved.search')} aria-label={t('saved.search')} value={find} onChange={(e) => setFind(e.target.value)} />}
      {!data.rows.length ? <Empty id="nothingSaved" acts={[{ label: t('nav.library'), onClick: () => go({ at: 'library' }) }]} /> : !rows.length ? <Empty id="noResults" /> : groups.map(([id, items]) => {
        const b = data.books.get(id);
        return (
          <section key={id}>
            <h2 className="bookname" lang={b?.lang.slice(0, 2)}>{b?.title}</h2>
            <ul className="keepsakes">{items.map((x) => (
              <li key={x.id}>
                <blockquote lang={x.lang.slice(0, 2)}>{x.text}</blockquote>
                {x.translation && <p className="tr">{x.translation}</p>}
                {x.note && <p className={`mynote ${/[\u0900-\u0DFF]/.test(x.note) ? 'indic' : ''}`}><span className="sr">{t('sv.note')}: </span><Icon name="pencil" />{x.note}</p>}
                {noting === x.id && <div className="noting">{phase === 'thinking' ? <InkLine mode="think" /> : <InkLine mode="voice" />}</div>}
                <div className="acts">
                  <button type="button" className="iconbtn" aria-label={t('saved.play')} title={t('saved.play')} onClick={() => { begin(); void say(x.text, x.lang); }}><Icon name="speaker" /></button>
                  <button type="button" className="iconbtn" aria-label={t('saved.go')} title={t('saved.go')} onClick={() => void toPage(x)}><Icon name="page" /></button>
                  <button type="button" className="iconbtn" aria-label={data.cards.has(`c:${x.id}`) ? t('saved.remembering') : t('saved.remember')} title={data.cards.has(`c:${x.id}`) ? t('saved.remembering') : t('saved.remember')} aria-pressed={data.cards.has(`c:${x.id}`)} disabled={data.cards.has(`c:${x.id}`)} onClick={() => void rememberThis(x).then(() => toast('cardMade'))}><Icon name="pencil" /></button>
                  <button type="button" className="iconbtn" aria-label={t('sv.addNote')} title={t('sv.addNote')} disabled={!!noting} onClick={() => { player.pause(); begin(); setNoting(x.id); void noteFor(x).finally(() => setNoting(null)); }}><Icon name="mic" /></button>
                  <button type="button" className="iconbtn" aria-label={t('act.delete')} title={t('act.delete')} onClick={async () => { const card = await db.cards.get(`c:${x.id}`); await unsave(x); toast('removed', { undo: () => { void db.saved.put(x); if (card) void db.cards.put(card); announce(t('talk.saved')); } }); }}><Icon name="trash" /></button>
                  <span className="small">{b?.chapters[x.ch]?.title}</span>
                </div>
              </li>))}
            </ul>
          </section>
        );
      })}
    </div>
  );
}
