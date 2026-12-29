import { useState } from 'react';
import { KINDS, type ProfileKind } from '../profiles/presets';
import type { Profile } from '../db/db';
import { addProfile, confirm, go, useApp, useProfile, useT } from './store';
import type { Key } from '../strings';
import { close as closeBook, isReading } from '../engine/player';
import { Sheet } from '../ui/kit';
import { Icon, type IconName } from '../ui/icons';

export const KIND_ICON: Record<ProfileKind, IconName> = { listen: 'ear', busy: 'walk', child: 'smile', elder: 'glasses', learner: 'open' };

/** A reader's initial on a round of their own colour, so readers on one phone are easy to tell apart. */
export function Avatar({ p, big }: { p: Pick<Profile, 'name' | 'kind'>; big?: boolean }) {
  return <span className={`avatar ${big ? 'big' : ''}`} data-kind={p.kind} aria-hidden="true"><Icon name={KIND_ICON[p.kind]} /></span>;
}

/** Who is reading: switch to another reader on this phone, or add one. */
export function ReadersSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const { profile, profiles } = useApp();
  const [adding, setAdding] = useState(false);
  const sw = async (p: Profile) => {
    if (p.id === profile?.id) return onClose();
    if (isReading() && !(await confirm('switchReader'))) return;
    closeBook();
    useProfile(p);
    onClose();
    go({ at: 'library' });
  };
  const add = (k: ProfileKind) => { closeBook(); onClose(); void addProfile(k, t(`who.${k}` as Key), profile!.settings.appLang).then(() => go({ at: 'library' })); };
  return (
    <Sheet title={adding ? t('rd.pick') : t('rd.title')} onClose={onClose}>
      {!adding ? <>
        <ul className="cardlist">
          {profiles.map((p) => (
            <li key={p.id}><button type="button" className="item" aria-current={p.id === profile?.id || undefined} onClick={() => void sw(p)}>
              <Avatar p={p} /><span><b>{p.name}</b><small>{p.id === profile?.id ? t('rd.current') : t(`who.${p.kind}` as Key)}</small></span>
              {p.id === profile?.id ? <Icon name="check" className="tick" /> : <Icon name="right" />}
            </button></li>
          ))}
        </ul>
        <ul className="cardlist" style={{ marginTop: 12 }}>
          <li><button type="button" className="item" onClick={() => setAdding(true)}><span className="avatar plus" aria-hidden="true"><Icon name="plus" /></span><span><b>{t('rd.add')}</b><small>{t('rd.addSub')}</small></span><Icon name="right" /></button></li>
        </ul>
      </> : (
        <ul className="cardlist">
          {KINDS.map((k) => <li key={k}><button type="button" className="item" onClick={() => add(k)}><Avatar p={{ kind: k, name: '' }} /><span><b>{t(`who.${k}` as Key)}</b><small>{t(`who.${k}.b` as Key)}</small></span><Icon name="right" /></button></li>)}
        </ul>
      )}
    </Sheet>
  );
}
