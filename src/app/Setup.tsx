import { useEffect, useState } from 'react';
import { LANGS, LANG_SELF, type Lang } from '../books/lang';
import { KINDS, type ProfileKind } from '../profiles/presets';
import { addProfile, go, useApp } from './store';
import { hasMenus, translate, type Key } from '../strings';
import { begin, hear, live, say, useTalk } from '../engine/talk';
import { findLang, normal } from '../engine/intents';
import { detectLang } from '../books/lang';
import { InkLine, StateNote, useMainFocus } from '../ui/kit';
import { Icon } from '../ui/icons';
import { Avatar } from './Readers';

const KIND_WORDS: [ProfileKind, RegExp][] = [
  ['learner', /learn|dyslexi|seekh|सीख/], ['listen', /listen|blind|sunn?|suno|only|सुन|दृष्टि|अंधे|ब्लाइंड/], ['busy', /busy|vyast|बिज़ी|बिजी|व्यस्त/], ['child', /child|kid|bach+a|bach+e|बच्च|चाइल्ड/], ['elder', /elder|old|senior|buz|bujurg|बुज़ुर्ग|बुजुर्ग|बूढ़/],
];
export const findKind = (said: string) => { const s = normal(said); return KIND_WORDS.find(([, re]) => re.test(s))?.[0]; };

function TitlePage({ onBegin }: { onBegin: () => void }) {
  const t = (k: Key) => translate(navigator.language.startsWith('hi') ? 'hi-IN' : 'en-IN', k);
  const ref = useMainFocus<HTMLButtonElement>();
  return (
    <main><button ref={ref} type="button" className="titlepage" onClick={onBegin}>
      <span className="name"><span className="big" lang="hi">पन्ना</span><span className="rule" style={{ display: 'block' }} /><span className="line" style={{ display: 'block' }}>{t('app.tag')}</span></span>
      <span className="foot"><b>{t('start.title')}</b><span className="quiet">{t('start.body')}</span></span>
    </button></main>
  );
}
/** Listen only, on every return visit: the whole screen is one button. */
export const TapToBegin = () => <TitlePage onBegin={() => { /* the first touch is handled in App; this screen then gives way */ }} />;

/** First run: who, then which language. Both can be answered by voice or by touch. */
export function Setup() {
  const [step, setStep] = useState<'title' | 'who' | 'lang'>(useApp.getState().touched ? 'who' : 'title');
  const [kind, setKind] = useState<ProfileKind>('busy');
  const [lang, setLang] = useState<Lang>(navigator.language.startsWith('hi') ? 'hi-IN' : 'en-IN');
  const { phase, problem } = useTalk();
  const t = (k: Key, p?: Record<string, string>) => translate(lang, k, p);
  const ref = useMainFocus<HTMLHeadingElement>(step);

  const done = async (l: Lang, k = kind) => { begin(); await addProfile(k, translate(l, `who.${k}` as Key), l); go({ at: 'library' }, true); };
  const pickKind = (k: ProfileKind) => { begin(); setKind(k); setStep('lang'); };

  useEffect(() => {
    if (step === 'title') return;
    const n = begin();
    void (async () => {
      const spokenLang: Lang = hasMenus(lang) ? lang : 'en-IN';
      if (!(await say(t(step === 'who' ? 'who.say' : 'lang.say'), spokenLang))) return;
      for (let tries = 0; tries < 3 && live(n); tries++) {
        const h = await hear({ patience: 20_000 });
        if (!live(n) || !h) return;
        if (step === 'who') { const k = findKind(h.text); if (k) return pickKind(k); }
        else { const l = findLang(h.text) ?? (detectLang(h.text) !== 'en-IN' && detectLang(h.text) !== 'hi-IN' ? detectLang(h.text) : undefined); if (l) return void done(l); }
        if (!(await say(t('st.notUnderstood.t'), spokenLang)) || !(await say(t(step === 'who' ? 'who.say' : 'lang.say'), spokenLang))) return;
      }
    })();
    return () => { begin(); };
    // Runs once for each step; the choices themselves move the step on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step]);

  if (step === 'title') return <TitlePage onBegin={() => setStep('who')} />;
  return (
    <main className="setup">
      <p className="eyebrow">{t('who.step', { n: step === 'who' ? '1' : '2' })}</p>
      <h1 ref={ref} tabIndex={-1}>{t(step === 'who' ? 'who.title' : 'lang.title')}</h1>
      <p className="lead">{t(step === 'who' ? 'who.body' : 'lang.body')}</p>
      <div className={`voiceline ${phase !== 'idle' || problem ? 'on' : ''}`} aria-hidden={!problem}>{phase === 'listening' || phase === 'hearing' ? <InkLine mode="voice" /> : problem ? <StateNote id={problem} /> : phase === 'thinking' ? <InkLine mode="think" /> : null}</div>
      {step === 'who' ? (
        <ul className="cardlist">{KINDS.map((k) => <li key={k}><button type="button" className="item big" onClick={() => pickKind(k)}><Avatar p={{ kind: k, name: '' }} /><span><b>{t(`who.${k}` as Key)}</b><small>{t(`who.${k}.b` as Key)}</small></span><Icon name="right" /></button></li>)}</ul>
      ) : (
        <div className="langs">{LANGS.map((l) => <button key={l} type="button" lang={l.slice(0, 2)} onClick={() => { setLang(l); void done(l); }}>{LANG_SELF[l]}</button>)}</div>
      )}
    </main>
  );
}
