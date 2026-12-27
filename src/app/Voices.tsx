import { useEffect, useRef, useState } from 'react';
import { db, deleteVoice, uid, type LovedVoice } from '../db/db';
import { useLiveQuery } from '../db/live';
import type { Lang } from '../books/lang';
import { appLang, confirm, go, setSettings, toast, useApp, useT } from './store';
import { cloneTts } from '../engine/api';
import { recordVoice, MAX_SECONDS } from '../engine/record';
import { begin, mic } from '../engine/talk';
import { pause } from '../engine/player';
import type { StateId } from '../strings/states';
import { InkLine, Picks, StateNote, useMainFocus } from '../ui/kit';
import { Icon } from '../ui/icons';

/** One audio element for this screen, so a new sound always stops the last. */
const speaker = new Audio();
let lastUrl = '';
function playBlob(b: Blob) {
  speaker.pause();
  if (lastUrl) URL.revokeObjectURL(lastUrl);
  lastUrl = URL.createObjectURL(b);
  speaker.src = lastUrl;
  void speaker.play().catch(() => {});
}

type Take = { wav: Blob; seconds: number };

/**
 * "Read in a loved one's voice": record about fifteen seconds of your own voice, with consent, and Panna reads
 * books in it. The recording stays on this phone.
 */
export function Voices() {
  const t = useT();
  const profile = useApp((s) => s.profile)!;
  const voices = useLiveQuery(() => db.voices.where('profileId').equals(profile.id).sortBy('createdAt'), [profile.id]);
  const [making, setMaking] = useState(false);
  const using = profile.settings.ownVoice ?? null;
  const main = useMainFocus<HTMLButtonElement>(making);

  useEffect(() => { pause(); begin(); return () => { speaker.pause(); }; }, []);

  const hear = async (v: LovedVoice) => {
    try { playBlob(await cloneTts(t('vo.lovedLine', { name: v.name }), appLang(), v.wav)); } catch { toast('ownVoiceFailed', { params: { name: v.name } }); }
  };
  const remove = async (v: LovedVoice) => {
    if (!(await confirm('deleteVoice', { name: v.name }))) return;
    await deleteVoice(v.id);
    if (using === v.id) setSettings({ ownVoice: null });
    toast('removed');
  };

  return (
    <div className="sheetpage voices">
      <header className="pagehead">
        <button type="button" className="iconbtn" aria-label={t('act.back')} onClick={() => (history.length > 1 ? history.back() : go({ at: 'settings' }))}><Icon name="back" /></button>
        <h1>{t('vo.title')}</h1>
      </header>
      <p className="lead">{t('vo.lead')}</p>

      {making ? <NewVoice onDone={() => setMaking(false)} /> : (
        <>
          <section className="section">
            <h2>{t('vo.reading')}</h2>
            <Picks label={t('vo.reading')} value={using ?? ''} options={[{ v: '', label: t('vo.narrator') }, ...(voices ?? []).map((v) => ({ v: v.id, label: v.name }))]} onPick={(v) => setSettings({ ownVoice: v || null })} />
          </section>
          <section className="section">
            <h2>{t('vo.list')}</h2>
            {voices && !voices.length && <p className="quiet">{t('vo.none')}</p>}
            <ul className="rows">
              {(voices ?? []).map((v) => (
                <li key={v.id} className="voice">
                  <span className="voicename"><b>{v.name}</b><small>{using === v.id ? t('vo.using') : t('vo.seconds', { n: Math.round(v.seconds) })}</small></span>
                  <span className="btns">
                    <button type="button" className="btn plain" onClick={() => void hear(v)}><Icon name="speaker" />{t('vo.hear')}</button>
                    <button type="button" className="btn plain bad" onClick={() => void remove(v)}><Icon name="trash" />{t('vo.delete')}</button>
                  </span>
                </li>
              ))}
            </ul>
            <button type="button" ref={main} className="btn main" style={{ marginTop: '1.25rem' }} onClick={() => setMaking(true)}><Icon name="mic" />{t('vo.new')}</button>
          </section>
        </>
      )}
    </div>
  );
}

function NewVoice({ onDone }: { onDone: () => void }) {
  const t = useT();
  const profile = useApp((s) => s.profile)!;
  const [name, setName] = useState('');
  const [agreed, setAgreed] = useState(false);
  const [lang, setLang] = useState<Lang>(appLang() === 'hi-IN' ? 'hi-IN' : 'en-IN');
  const [phase, setPhase] = useState<'ready' | 'recording' | 'review' | 'making'>('ready');
  const [second, setSecond] = useState(0);
  const [take, setTake] = useState<Take | null>(null);
  const [problem, setProblem] = useState<StateId | null>(null);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => stop.current?.abort('cancel'), []);

  const start = async () => {
    setProblem(null); setTake(null); setSecond(0); setPhase('recording');
    speaker.pause();
    const ctl = (stop.current = new AbortController());
    const r = await recordVoice({ signal: ctl.signal, onLevel: (l) => { mic.level = l; }, onSecond: setSecond });
    if (stop.current !== ctl) return;
    if (r.ok) { setTake({ wav: r.wav, seconds: r.seconds }); setPhase('review'); return; }
    setPhase('ready');
    if (r.why !== 'stopped') setProblem(({ short: 'voiceShort', quiet: 'voiceQuiet', blocked: 'micBlocked', nomic: 'noMic', unsupported: 'oldBrowser' } as const)[r.why]);
  };
  const tryIt = async () => {
    if (!take) return;
    setPhase('making');
    try { playBlob(await cloneTts(t('vo.sample'), lang, take.wav)); } catch { setProblem('ownVoiceFailed'); }
    setPhase('review');
  };
  const save = async () => {
    if (!take) return;
    const id = uid(), who = name.trim();
    await db.voices.add({ id, profileId: profile.id, name: who, wav: take.wav, seconds: take.seconds, consentAt: Date.now(), createdAt: Date.now() });
    setSettings({ ownVoice: id });
    toast('voiceSaved', { params: { name: who } });
    onDone();
  };
  const ready = agreed && name.trim().length > 0;

  return (
    <div className="newvoice">
      <section className="section">
        <h2><span className="step">1</span>{t('vo.step1')}</h2>
        <input className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} placeholder={t('vo.namePh')} aria-label={t('vo.step1')} />
      </section>
      <section className="section">
        <h2><span className="step">2</span>{t('vo.step2')}</h2>
        <label className="consent"><input type="checkbox" className="sr" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} /><span className="tick" aria-hidden="true"><Icon name="check" /></span><span>{t('vo.consent')}</span></label>
        <p className="quiet small rules"><Icon name="lock" />{t('vo.rules')}</p>
      </section>
      <section className="section">
        <h2><span className="step">3</span>{t('vo.step3')}</h2>
        <Picks label={t('vo.passageLang')} value={lang} options={[{ v: 'en-IN' as Lang, label: 'English' }, { v: 'hi-IN' as Lang, label: 'हिन्दी' }]} onPick={setLang} />
        <blockquote className="passage" lang={lang.slice(0, 2)}>{t(lang === 'hi-IN' ? 'vo.passage.hi' : 'vo.passage.en')}</blockquote>
        <p className="quiet small">{t('vo.tips')}</p>
        {problem && <StateNote id={problem} params={{ name: name.trim() }} boxed live />}
        <div className="recorder" aria-live="polite">
          {phase === 'recording' ? (
            <>
              <div className="recline"><InkLine mode="voice" /></div>
              <p className="recclock">{t('vo.recording', { n: second })}<span className="recbar" aria-hidden="true"><i style={{ width: `${(second / MAX_SECONDS) * 100}%` }} /></span></p>
              <button type="button" className="btn main" onClick={() => stop.current?.abort('done')}><Icon name="pause" />{t('vo.stop')}</button>
            </>
          ) : phase === 'ready' ? (
            <button type="button" className="btn main" disabled={!ready} onClick={() => void start()}><Icon name="mic" />{t('vo.record')}</button>
          ) : (
            <>
              <p className="taken"><Icon name="check" />{t('vo.seconds', { n: Math.round(take?.seconds ?? 0) })}</p>
              {phase === 'making' ? <StateNote id="thinking" /> : null}
              <div className="btns">
                <button type="button" className="btn" onClick={() => take && playBlob(take.wav)}><Icon name="play" />{t('vo.listen')}</button>
                <button type="button" className="btn" disabled={phase === 'making'} onClick={() => void tryIt()}><Icon name="speaker" />{t('vo.hear')}</button>
                <button type="button" className="btn plain" onClick={() => void start()}><Icon name="again" />{t('vo.again')}</button>
              </div>
              <button type="button" className="btn main" style={{ marginTop: '1rem' }} onClick={() => void save()}><Icon name="check" />{t('vo.save')}</button>
            </>
          )}
        </div>
      </section>
      <button type="button" className="btn plain" style={{ marginTop: '1.5rem' }} onClick={onDone}>{t('act.cancel')}</button>
    </div>
  );
}
