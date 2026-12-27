import { useEffect, useState } from 'react';
import { deleteProfile, db } from '../db/db';
import { LANGS, LANG_SELF, type Lang } from '../books/lang';
import { KINDS, SPEEDS, type ProfileKind, type Settings } from '../profiles/presets';
import { addProfile, boot, confirm, devMode, go, setSettings, t as tr, useApp, useProfile, useT } from './store';
import { hasMenus, type Key } from '../strings';
import { begin, handsFree, say, standBy } from '../engine/talk';
import { charsUsed, panna } from '../engine/voice';
import { isReading, close as closeBook, pause } from '../engine/player';
import { Picks } from '../ui/kit';
import { Icon } from '../ui/icons';

export function SettingsScreen() {
  const t = useT();
  const { profile, profiles, voice } = useApp();
  const [adding, setAdding] = useState(false);
  const s = profile!.settings;
  useEffect(() => { pause(); if (handsFree()) void standBy(`${tr('set.title')}. ${tr('talk.help')}`); return () => { begin(); }; }, []);

  const sw = async (id: string) => {
    if (id === profile!.id) return;
    if (isReading() && !(await confirm('switchReader'))) return;
    closeBook();
    useProfile(profiles.find((p) => p.id === id)!);
    go({ at: 'library' });
  };
  const clear = async () => {
    if (!(await confirm('clearProfile', { name: profile!.name }))) return;
    closeBook(); panna.stop();
    await deleteProfile(profile!.id);
    await boot();
    go({ at: 'library' });
  };
  const pick = <K extends keyof Settings>(k: K) => (v: Settings[K]) => setSettings({ [k]: v } as Partial<Settings>);
  const yesNo = (k: 'contrast' | 'prompts' | 'sounds') => <Picks label={t(`set.${k}` as Key)} value={s[k] ? 1 : 0} options={[{ v: 1, label: t('set.on') }, { v: 0, label: t('set.off') }]} onPick={(v) => setSettings({ [k]: v === 1 })} />;
  const row = (label: string, body: React.ReactNode) => <div className="setrow"><b>{label}</b><div>{body}</div></div>;

  return (
    <div className="sheetpage">
      <header className="pagehead"><h1>{t('set.title')}</h1></header>
      <section>
        <h2 className="subhead">{t('set.reader')}</h2>
        {row(t('name.label'), <input className="input" key={profile!.id} defaultValue={profile!.name} aria-label={t('name.label')} maxLength={40} onBlur={(e) => { const name = e.target.value.trim() || t(`who.${profile!.kind}` as Key); void db.profiles.update(profile!.id, { name }); useProfile({ ...profile!, name }); }} />)}
        {profiles.length > 1 && row(t('set.switch'), <Picks label={t('set.switch')} value={profile!.id} options={profiles.map((p) => ({ v: p.id, label: p.name }))} onPick={(id) => void sw(id)} />)}
        {row(t('set.addReader'), adding ? <ul className="rows">{KINDS.map((k: ProfileKind) => <li key={k}><button type="button" className="row" onClick={() => { closeBook(); void addProfile(k, t(`who.${k}` as Key), s.appLang).then(() => go({ at: 'library' })); }}><span><b>{t(`who.${k}` as Key)}</b><small>{t(`who.${k}.b` as Key)}</small></span><Icon name="right" /></button></li>)}</ul> : <button type="button" className="btn" onClick={() => setAdding(true)}><Icon name="plus" />{t('set.addReader')}</button>)}
      </section>
      <section className="section">
        <h2>{t('set.reading')}</h2>
        {row(t('set.appLang'), <><select className="select" aria-label={t('set.appLang')} value={s.appLang} onChange={(e) => setSettings({ appLang: e.target.value as Lang })}>{LANGS.map((l) => <option key={l} value={l}>{LANG_SELF[l]}</option>)}</select>{!hasMenus(s.appLang) && <p className="quiet small" style={{ marginTop: 8 }}>{t('lang.menusEnglish', { lang: LANG_SELF[s.appLang] })}</p>}</>)}
        {row(t('set.voice'), <><Picks label={t('set.voice')} value={s.voice} options={(['narration', 'warm'] as const).map((v) => ({ v, label: t(`set.voice.${v}` as Key) }))} onPick={pick('voice')} /><button type="button" className="btn plain" onClick={() => { begin(); void say(t('set.voiceSample')); }}><Icon name="speaker" />{t('set.tryVoice')}</button></>)}
        {row(t('pl.voices'), <button type="button" className="btn" onClick={() => go({ at: 'voices' })}><Icon name="mic" />{s.ownVoice ? t('vo.using') : t('vo.new')}</button>)}
        {row(t('set.speed'), <Picks label={t('set.speed')} value={s.rate} options={[...new Set([...SPEEDS, s.rate])].sort((a, b) => a - b).map((v) => ({ v, label: `${v}×` }))} onPick={pick('rate')} />)}
        {row(t('set.end'), <Picks label={t('set.end')} value={s.atEnd} options={(['ask', 'continue'] as const).map((v) => ({ v, label: t(`set.end.${v}` as Key) }))} onPick={pick('atEnd')} />)}
      </section>
      <section className="section">
        <h2>{t('set.looks')}</h2>
        {row(t('set.text'), <Picks label={t('set.text')} value={s.text} options={([1, 2, 3] as const).map((v) => ({ v, label: t(`set.text.${v}` as Key) }))} onPick={pick('text')} />)}
        {row(t('set.theme'), <Picks label={t('set.theme')} value={s.theme} options={(['auto', 'day', 'night'] as const).map((v) => ({ v, label: t(`set.theme.${v}` as Key) }))} onPick={pick('theme')} />)}
        {row(t('set.contrast'), yesNo('contrast'))}
      </section>
      <section className="section">
        <h2>{t('set.talking')}</h2>
        {row(t('set.headphone'), <Picks label={t('set.headphone')} value={s.headphone} options={(['talk', 'pause'] as const).map((v) => ({ v, label: t(`set.headphone.${v}` as Key) }))} onPick={pick('headphone')} />)}
        {row(t('set.prompts'), yesNo('prompts'))}
        {row(t('set.sounds'), yesNo('sounds'))}
      </section>
      <section className="section">
        <p className="quiet small" style={{ maxWidth: '38rem', marginBottom: '1.25rem' }}>{t('set.device')}</p>
        <button type="button" className="btn bad" onClick={() => void clear()}><Icon name="trash" />{t('set.clear')}</button>
        {devMode && <p className="quiet small" style={{ marginTop: '1.5rem' }}>Voice: {voice}. Read aloud from this device: {charsUsed().toLocaleString()} characters, about ₹{((charsUsed() / 1000) * 2).toFixed(2)}. <a href="#/states">States</a></p>}
      </section>
    </div>
  );
}
