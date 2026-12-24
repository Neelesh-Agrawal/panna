import { useEffect, useMemo, useState } from 'react';
import { go, useT } from './store';
import { begin, cancel } from '../engine/talk';
import { openBook, usePlayer } from '../engine/player';
import { letters, practiceWords, praise, spellNow } from '../engine/spell';
import { say } from '../engine/talk';
import { detectLang } from '../books/lang';
import { sound } from '../engine/sounds';
import { Icon } from '../ui/icons';

const ABC = [...'abcdefghijklmnopqrstuvwxyz'];
/** Indian scripts have too many aksharas for a keyboard, so offer the word's own, mixed with a few from other words. */
function tiles(word: string, others: string[]): string[] {
  if (/^[a-z]+$/.test(word)) return ABC;
  const own = [...new Set(letters(word))];
  const more = [...new Set(others.flatMap(letters))].filter((c) => !own.includes(c)).slice(0, Math.max(3, 9 - own.length));
  return [...own, ...more].sort((a, b) => a.localeCompare(b));
}

export function Spell({ id }: { id: string }) {
  const t = useT();
  const { book, list } = usePlayer();
  const [i, setI] = useState(0);
  const [at, setAt] = useState(0);
  const [wrong, setWrong] = useState<string[]>([]);
  useEffect(() => { void openBook(id); return cancel; }, [id]);
  const words = useMemo(() => practiceWords(list.map((x) => x.t).join(' ')), [list]);
  const word = words[i % Math.max(1, words.length)];
  const lang = word ? detectLang(word) : 'en-IN';
  useEffect(() => { setAt(0); setWrong([]); if (word) { begin(); void say(word, lang); } }, [word, lang, i]);
  if (!book) return null;
  const spelt = word ? letters(word) : [];
  const done = at >= spelt.length;
  const choose = (c: string) => {
    if (done) return;
    if (c === spelt[at]) {
      setWrong([]); setAt(at + 1); begin();
      if (at + 1 === spelt.length) { void sound('saved'); void say(word, lang).then((ok) => { if (ok) void praise(); }); } else void say(c.toUpperCase(), lang);
    } else { setWrong([...wrong, c]); begin(); void sound('unsure'); void say(t('sp.try')); }
  };
  return (
    <main className="focuspage">
      <header><button type="button" className="iconbtn" aria-label={t('act.back')} onClick={() => go({ at: 'read', id })}><Icon name="back" /></button><p>{t('sp.title')}</p></header>
      {!word ? <div className="mid"><p className="q serif">{t('sp.none')}</p></div> : <>
        <div className="mid">
          <h1 className="q">{done ? t('sp.right') : t('sp.spell')}</h1>
          <div className="slots" lang={lang.slice(0, 2)} role="img" aria-label={`${t('sp.soFar')}: ${spelt.slice(0, at).join(' ')}`}>{spelt.map((c, k) => <span key={k} className={k === at ? 'cur' : ''}>{k < at ? c : ''}</span>)}</div>
          <div className="btns"><button type="button" className="btn" onClick={() => { begin(); void say(word, lang); }}><Icon name="speaker" />{t('sp.hear')}</button><button type="button" className="btn plain" onClick={() => { setAt(spelt.length); void spellNow(word); }}>{t('sp.show')}</button></div>
          {wrong.length > 0 && <div role="status"><p className="quiet" style={{ marginTop: 14 }}>{t('sp.try')}</p></div>}
        </div>
        <div className="foot">
          {done ? <button type="button" className="btn main" autoFocus onClick={() => setI(i + 1)}>{t('sp.next')}</button> : <div className="letters" lang={lang.slice(0, 2)} role="group" aria-label={t('sp.letters')}>{tiles(word, words.filter((w) => w !== word)).map((c) => <button key={c} type="button" className={wrong.includes(c) ? 'off' : ''} onClick={() => choose(c)}>{c}</button>)}</div>}
        </div>
      </>}
    </main>
  );
}
