import { translate } from '../strings';
import { STATES, stateKey, type StateId, type StateKind } from '../strings/states';
import { InkLine, StateNote } from '../ui/kit';
import { useState } from 'react';
import type { Lang } from '../books/lang';
import { useApp } from './store';
import { PRESETS } from '../profiles/presets';

const SAMPLE = { title: 'The Brass Lamp', name: 'Asha', what: 'save this', n: 3, m: 42, lang: 'தமிழ்' };

/** Hidden page (/states?dev=1): every state in both themes, to check and photograph in one place. */
export function States() {
  const [lang, setLang] = useState<Lang>('en-IN');
  const kinds = [...new Set(Object.values(STATES).map((s) => s[0]))] as StateKind[];
  const show = (l: Lang) => { setLang(l); useApp.setState({ profile: { id: 'gallery', kind: 'busy', name: 'Gallery', createdAt: 0, heard: {}, settings: { ...PRESETS.busy, appLang: l } } }); };
  return (
    <main>
      <header className="sheetpage" style={{ maxWidth: 'none', paddingBottom: '1rem' }}><h1>{translate(lang, 'gal.title')}</h1><div className="picks" style={{ marginTop: 16 }}><button type="button" className="pick" aria-pressed={lang === 'en-IN'} onClick={() => show('en-IN')}>English</button><button type="button" className="pick" aria-pressed={lang === 'hi-IN'} onClick={() => show('hi-IN')}>हिन्दी</button></div></header>
      {(['day', 'night'] as const).map((theme) => (
        <section key={theme} className="panelset" data-theme={theme}>
          {kinds.map((k) => <div key={k}><h2 style={{ margin: '1.5rem 0 0.75rem' }}>{k}</h2><div className="gallery">{(Object.keys(STATES) as StateId[]).filter((id) => STATES[id][0] === k).map((id) => (
            <div className="cell" key={id}><code>{id}</code><StateNote id={id} params={SAMPLE} act={hasAction(id) ? () => {} : undefined} /></div>))}</div></div>)}
          <h2 style={{ margin: '1.5rem 0 0.75rem' }}>Ink line</h2><div className="gallery"><div className="cell"><InkLine mode="think" /></div></div>
        </section>
      ))}
    </main>
  );
}
const hasAction = (id: StateId) => translate('en-IN', stateKey(id, 'a')) !== undefined;
