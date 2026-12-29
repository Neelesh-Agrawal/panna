import { useEffect, useState } from 'react';
import { deleteProfile, db } from '../db/db';
import { LANGS, LANG_SELF, type Lang } from '../books/lang';
import { SPEEDS, type Settings } from '../profiles/presets';
import { boot, confirm, devMode, go, install, setSettings, t as tr, useApp, useInstall, useProfile, useT } from './store';
import { Avatar, ReadersSheet } from './Readers';
import { hasMenus, type Key } from '../strings';
import { begin, handsFree, say, standBy } from '../engine/talk';
import { charsUsed, panna } from '../engine/voice';
import { close as closeBook, pause } from '../engine/player';
import { Picks } from '../ui/kit';
import { Icon, type IconName } from '../ui/icons';

export function SettingsScreen() {
  const t = useT();
  const { profile, voice } = useApp();
  const [readers, setReaders] = useState(false);
  const offer = useInstall((x) => x.offer);
  const installed = useInstall((x) => x.installed);
  const s = profile!.settings;
  useEffect(() => { pause(); if (handsFree()) void standBy(`${tr('set.title')}. ${tr('talk.help')}`); return () => { begin(); }; }, []);

  const clear = async () => {
    if (!(await confirm('clearProfile', { name: profile!.name }))) return;
    closeBook(); panna.stop();
    await deleteProfile(profile!.id);
    await boot();
    go({ at: 'library' });
  };
  const pick = <K extends keyof Settings>(k: K) => (v: Settings[K]) => setSettings({ [k]: v } as Partial<Settings>);
  const yesNo = (k: 'contrast' | 'prompts' | 'sounds') => <Picks label={t(`set.${k}` as Key)} value={s[k] ? 1 : 0} options={[{ v: 1, label: t('set.on') }, { v: 0, label: t('set.off') }]} onPick={(v) => setSettings({ [k]: v === 1 })} />;
  /** One setting: what it is and what it does, then the control. */
  const item = (label: string, about: string, body: React.ReactNode, wide = false) => <div className={`setitem ${wide ? 'wide' : ''}`}><div className="setlabel"><b>{label}</b><small>{about}</small></div><div className="setctl">{body}</div></div>;
  const link = (icon: IconName, label: string, about: string, onClick: () => void) => <button type="button" className="item" onClick={onClick}><span className="disc"><Icon name={icon} /></span><span><b>{label}</b><small>{about}</small></span><Icon name="right" /></button>;

  return (
    <div className="sheetpage settings">
      <header className="pagehead"><h1>{t('set.title')}</h1></header>

      <section className="card profilecard">
        <Avatar p={profile!} big />
        <div className="who">
          <label className="sr" htmlFor="reader-name">{t('name.label')}</label>
          <input id="reader-name" className="nameinput" key={profile!.id} defaultValue={profile!.name} maxLength={40} onBlur={(e) => { const name = e.target.value.trim() || t(`who.${profile!.kind}` as Key); void db.profiles.update(profile!.id, { name }); useProfile({ ...profile!, name }); }} />
          <small>{t(`who.${profile!.kind}.b` as Key)}</small>
        </div>
        <button type="button" className="btn" onClick={() => setReaders(true)}><Icon name="swap" />{t('lib.switch')}</button>
      </section>

      <h2 className="sectitle">{t('set.langVoice')}</h2>
      <section className="card group">
        {item(t('set.appLang'), t('set.appLang.b'), <><select className="select" aria-label={t('set.appLang')} value={s.appLang} onChange={(e) => setSettings({ appLang: e.target.value as Lang })}>{LANGS.map((l) => <option key={l} value={l}>{LANG_SELF[l]}</option>)}</select>{!hasMenus(s.appLang) && <p className="quiet small" style={{ marginTop: 8 }}>{t('lang.menusEnglish', { lang: LANG_SELF[s.appLang] })}</p>}</>)}
        {item(t('set.voice'), t('set.voice.b'), <div className="inline"><Picks label={t('set.voice')} value={s.voice} options={(['narration', 'warm'] as const).map((v) => ({ v, label: t(`set.voice.${v}` as Key) }))} onPick={pick('voice')} /><button type="button" className="btn plain" onClick={() => { begin(); void say(t('set.voiceSample')); }}><Icon name="speaker" />{t('set.tryVoice')}</button></div>)}
        {link('mic', t('pl.voices'), s.ownVoice ? t('vo.using') : t('set.voices.b'), () => go({ at: 'voices' }))}
      </section>

      <h2 className="sectitle">{t('set.reading')}</h2>
      <section className="card group">
        {item(t('set.speed'), t('set.speed.b'), <Picks label={t('set.speed')} value={s.rate} options={[...new Set([...SPEEDS, s.rate])].sort((a, b) => a - b).map((v) => ({ v, label: `${v}×` }))} onPick={pick('rate')} />, true)}
        {item(t('set.end'), t('set.end.b'), <Picks label={t('set.end')} value={s.atEnd} options={(['ask', 'continue'] as const).map((v) => ({ v, label: t(`set.end.${v}` as Key) }))} onPick={pick('atEnd')} />, true)}
      </section>

      <h2 className="sectitle">{t('set.looks')}</h2>
      <section className="card group">
        {item(t('set.text'), t('set.text.b'), <Picks label={t('set.text')} value={s.text} options={([1, 2, 3] as const).map((v) => ({ v, label: t(`set.text.${v}` as Key) }))} onPick={pick('text')} />, true)}
        {item(t('set.theme'), '', <Picks label={t('set.theme')} value={s.theme} options={(['auto', 'day', 'night'] as const).map((v) => ({ v, label: t(`set.theme.${v}` as Key) }))} onPick={pick('theme')} />, true)}
        {item(t('set.contrast'), t('set.contrast.b'), yesNo('contrast'))}
      </section>

      <h2 className="sectitle">{t('set.talking')}</h2>
      <section className="card group">
        {item(t('set.headphone'), t('set.headphone.b'), <Picks label={t('set.headphone')} value={s.headphone} options={(['talk', 'pause'] as const).map((v) => ({ v, label: t(`set.headphone.${v}` as Key) }))} onPick={pick('headphone')} />, true)}
        {item(t('set.prompts'), t('set.prompts.b'), yesNo('prompts'))}
        {item(t('set.sounds'), t('set.sounds.b'), yesNo('sounds'))}
      </section>

      <h2 className="sectitle">{t('set.helpGroup')}</h2>
      <section className="card group">
        {link('question', t('set.help'), t('set.help.b'), () => go({ at: 'help' }))}
        {!installed && offer && link('download', t('lib.install'), t('lib.installSub'), () => void install())}
      </section>

      <section className="section">
        <p className="quiet small" style={{ maxWidth: '38rem', marginBottom: '1rem' }}><Icon name="lock" className="inl" /> {t('set.device')}</p>
        <button type="button" className="btn plain bad" onClick={() => void clear()}><Icon name="trash" />{t('set.clear')}</button>
        {devMode && <p className="quiet small" style={{ marginTop: '1.5rem' }}>Voice: {voice}. Read aloud from this device: {charsUsed().toLocaleString()} characters, about ₹{((charsUsed() / 1000) * 2).toFixed(2)}. <a href="#/states">States</a></p>}
      </section>
      {readers && <ReadersSheet onClose={() => setReaders(false)} />}
    </div>
  );
}
