import { useEffect } from 'react';
import { go, install, useInstall, useT } from './store';
import type { Key } from '../strings';
import { pause } from '../engine/player';
import { Icon, type IconName } from '../ui/icons';

/** The phrases people can say, in four plain groups. Shown in the help page and inside a book. */
export function SayList() {
  const t = useT();
  const groups: [IconName, Key, Key][] = [['next', 'say.move', 'say.move.l'], ['question', 'say.ask', 'say.ask.l'], ['ribbon', 'say.keep', 'say.keep.l'], ['speaker', 'say.how', 'say.how.l']];
  return (
    <ul className="saylist">
      {groups.map(([icon, title, lines]) => <li key={title}><Icon name={icon} /><div><b>{t(title)}</b><p>{t(lines)}</p></div></li>)}
    </ul>
  );
}

const QUESTIONS: [IconName, number][] = [[ 'open', 1], ['mic', 2], ['play', 3], ['more', 4], ['headphones', 5], ['settings', 6], ['smile', 7], ['speaker', 8], ['ribbon', 9], ['pencil', 10], ['download', 11], ['lock', 12]];

export function Help() {
  const t = useT();
  const offer = useInstall((s) => s.offer);
  const installed = useInstall((s) => s.installed);
  useEffect(() => { pause(); }, []);
  return (
    <div className="sheetpage help">
      <header className="pagehead">
        <button type="button" className="iconbtn" aria-label={t('act.back')} onClick={() => (history.length > 1 ? history.back() : go({ at: 'library' }))}><Icon name="back" /></button>
        <h1>{t('help.title')}</h1>
      </header>
      <p className="lead">{t('help.lead')}</p>

      <section className="card pad">
        <h2 className="cardtitle"><Icon name="mic" />{t('say.title')}</h2>
        <p className="quiet">{t('say.lead')}</p>
        <SayList />
      </section>

      <section className="faq">
        {QUESTIONS.map(([icon, n]) => (
          <details key={n} className="card" open={n === 2 || n === 6}>
            <summary><Icon name={icon} /><span>{t(`help.q${n}` as Key)}</span><Icon name="right" className="chev" /></summary>
            <p>{t(`help.a${n}` as Key)}</p>
            {n === 11 && !installed && offer && <div className="btns"><button type="button" className="btn main" onClick={() => void install()}><Icon name="download" />{t('lib.installBtn')}</button></div>}
          </details>
        ))}
      </section>
    </div>
  );
}
