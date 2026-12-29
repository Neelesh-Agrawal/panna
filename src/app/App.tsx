import { useEffect } from 'react';
import { useLiveQuery } from '../db/live';
import { devMode, useApp, useT, type Route } from './store';
import { BannerHost, ConfirmHost, ToastHost } from '../ui/kit';
import { Icon, type IconName } from '../ui/icons';
import type { Key } from '../strings';
import { book as reader, panna } from '../engine/voice';
import { interrupt } from '../engine/talk';
import * as player from '../engine/player';
import { saveHere } from '../memory/keep';
import { dueCards } from '../memory/review';
import { Setup, TapToBegin } from './Setup';
import { Library } from './Library';
import { Reader } from './Reader';
import { Saved } from './Saved';
import { Review } from './Review';
import { Tell } from './Tell';
import { Spell } from './Spell';
import { Scan } from './Scan';
import { SettingsScreen } from './Settings';
import { Voices } from './Voices';
import { Help } from './Help';
import { States } from './States';

/** Browsers need one tap before sound. The first one, wherever it lands, unlocks both voices. */
function onFirstTouch() {
  if (useApp.getState().touched) return;
  reader.unlock(); panna.unlock();
  useApp.setState({ touched: true });
}
addEventListener('click', onFirstTouch, true);
addEventListener('keydown', onFirstTouch, true);

addEventListener('keydown', (e) => {
  const el = e.target as HTMLElement;
  if (e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]') || el.closest('input, select, textarea')) return;
  const reading = useApp.getState().route.at === 'read';
  if (e.key === ' ' && !el.closest('button, a')) { e.preventDefault(); interrupt(); }
  else if (!reading) return;
  else if (e.key === 'k' || e.key === 'K') player.toggle();
  else if (e.key === 's' || e.key === 'S') void saveHere();
  else if (e.key === 'ArrowRight') { e.preventDefault(); player.next(); }
  else if (e.key === 'ArrowLeft') { e.preventDefault(); player.prev(); }
});

const NAV: [Route['at'], string, IconName, Key][] = [['library', '#/', 'library', 'nav.library'], ['saved', '#/saved', 'ribbon', 'nav.saved'], ['review', '#/review', 'pencil', 'nav.review'], ['settings', '#/settings', 'settings', 'nav.settings']];

export function App() {
  const t = useT();
  const { ready, profile, route, touched, live } = useApp();
  const s = profile?.settings;

  useEffect(() => {
    const dark = matchMedia('(prefers-color-scheme: dark)'), root = document.documentElement;
    const apply = () => {
      const night = s?.theme === 'night' || ((s?.theme ?? 'auto') === 'auto' && dark.matches);
      root.dataset.theme = night ? 'night' : 'day';
      root.dataset.text = String(s?.text ?? 1);
      root.dataset.contrast = s?.contrast ? 'high' : '';
      root.lang = (s?.appLang ?? 'en-IN').slice(0, 2);
      document.querySelector('meta[name=theme-color]')?.setAttribute('content', night ? '#14120F' : '#F6F1E7');
    };
    apply();
    dark.addEventListener('change', apply);
    return () => dark.removeEventListener('change', apply);
  }, [s]);

  // A new page starts at its top, like any app.
  useEffect(() => { scrollTo(0, 0); }, [route.at]);

  const due = useLiveQuery(() => (profile ? dueCards(profile.id).then((c) => c.length) : 0), [profile?.id]) ?? 0;

  if (!ready) return null;
  if (route.at === 'states') return devMode ? <States /> : <p className="sheetpage">Add ?dev=1 to the address to see this page.</p>;

  const screen = !profile ? <Setup /> : profile.kind === 'listen' && !touched ? <TapToBegin /> : (
    <>
      {route.at === 'library' && <Library key={profile.id} />}
      {route.at === 'read' && <Reader key={route.id} id={route.id} />}
      {route.at === 'saved' && <Saved />}
      {route.at === 'review' && <Review />}
      {route.at === 'tell' && <Tell id={route.id} />}
      {route.at === 'spell' && <Spell id={route.id} />}
      {route.at === 'scan' && <Scan />}
      {route.at === 'settings' && <SettingsScreen />}
      {route.at === 'voices' && <Voices />}
      {route.at === 'help' && <Help />}
    </>
  );
  const framed = profile && (profile.kind !== 'listen' || touched) && ['library', 'saved', 'review', 'settings', 'help'].includes(route.at);
  return (
    <div className={`${profile?.kind ?? ''} ${route.at === 'read' ? 'reading' : ''}`}>
      {framed ? (
        <div className="shell">
          <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); document.getElementById('main')?.focus(); }}>{t('app.skip')}</a>
          <BannerHost />
          <main id="main" tabIndex={-1}>{screen}</main>
          <nav className="nav" aria-label={t('nav.main')}>
            <p className="wordmark" aria-hidden="true">पन्ना<small>Panna</small></p>
            {NAV.map(([at, href, icon, key]) => (
              <a key={at} href={href} aria-current={route.at === at ? 'page' : undefined}><Icon name={icon} />{t(key)}{at === 'review' && due > 0 && <span className="count" aria-label={t('rev.due', { n: due })}>{due}</span>}</a>
            ))}
          </nav>
        </div>
      ) : screen}
      <ToastHost />
      <ConfirmHost />
      <p className="sr" role="status" aria-live="polite">{live}</p>
    </div>
  );
}
