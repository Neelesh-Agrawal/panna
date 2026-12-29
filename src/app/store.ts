import { create } from 'zustand';
import { db, uid, type Profile } from '../db/db';
import { PRESETS, type ProfileKind, type Settings } from '../profiles/presets';
import { menuLang, translate, type Key, type Params } from '../strings';
import { stateKey, type StateId } from '../strings/states';

export type Route =
  | { at: 'start' } | { at: 'library' } | { at: 'read'; id: string } | { at: 'scan' } | { at: 'saved' } | { at: 'review' }
  | { at: 'tell'; id: string } | { at: 'spell'; id: string } | { at: 'settings' } | { at: 'voices' } | { at: 'help' } | { at: 'states' };

export interface Toast { id: number; state: StateId; params?: Params; undo?: () => void; action?: () => void }
export interface Ask { state: StateId; params?: Params; resolve: (yes: boolean) => void }

interface App {
  ready: boolean; profile: Profile | null; profiles: Profile[]; route: Route; touched: boolean; online: boolean;
  voice: 'sarvam' | 'device'; toast: Toast | null; banner: StateId | null; ask: Ask | null; live: string;
}
export const useApp = create<App>(() => ({
  ready: false, profile: null, profiles: [], route: readHash(), touched: false, online: navigator.onLine,
  voice: 'sarvam', toast: null, banner: navigator.onLine ? null : 'offline', ask: null, live: '',
}));
const get = useApp.getState, set = useApp.setState;

export const devMode = new URLSearchParams(location.search).has('dev');
function readHash(): Route {
  if (location.pathname === '/states') return { at: 'states' };
  const [at, id] = location.hash.replace(/^#\/?/, '').split('/');
  if ((at === 'read' || at === 'tell' || at === 'spell') && id) return { at, id };
  if (at === 'scan' || at === 'saved' || at === 'review' || at === 'settings' || at === 'voices' || at === 'help' || at === 'states') return { at };
  return { at: 'library' };
}
export function go(route: Route, replace = false) {
  const hash = `#/${route.at === 'library' ? '' : route.at}${'id' in route ? `/${route.id}` : ''}`;
  if (replace) { history.replaceState(null, '', hash); set({ route }); } else if (location.hash === hash) set({ route }); else location.hash = hash;
}
addEventListener('hashchange', () => set({ route: readHash() }));

/** Chrome offers to install the app once; keep that offer so a button can show it later. */
interface InstallPrompt extends Event { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> }
export const useInstall = create<{ offer: InstallPrompt | null; installed: boolean }>(() => ({
  offer: null, installed: typeof matchMedia !== 'undefined' && (matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true),
}));
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); useInstall.setState({ offer: e as InstallPrompt }); });
addEventListener('appinstalled', () => useInstall.setState({ offer: null, installed: true }));
export async function install() {
  const offer = useInstall.getState().offer;
  if (!offer) return go({ at: 'help' });
  await offer.prompt();
  await offer.userChoice.catch(() => null);
  useInstall.setState({ offer: null });
}

export async function boot() {
  const profiles = await db.profiles.toArray();
  const last = localStorage.getItem('panna.reader');
  set({ profiles, profile: profiles.find((p) => p.id === last) ?? profiles[0] ?? null, ready: true });
}
export async function addProfile(kind: ProfileKind, name: string, appLang: Settings['appLang']) {
  const p: Profile = { id: uid(), kind, name, settings: { ...PRESETS[kind], appLang }, createdAt: Date.now(), heard: {} };
  await db.profiles.add(p);
  useProfile(p);
}
export function useProfile(p: Profile) {
  localStorage.setItem('panna.reader', p.id);
  set((s) => ({ profile: p, profiles: [...s.profiles.filter((x) => x.id !== p.id), p] }));
}
export function setSettings(patch: Partial<Settings>) {
  const p = get().profile;
  if (!p) return;
  const next = { ...p, settings: { ...p.settings, ...patch } };
  void db.profiles.update(p.id, { settings: next.settings });
  set((s) => ({ profile: next, profiles: s.profiles.map((x) => (x.id === p.id ? next : x)) }));
}
/** How often a prompt has been heard, so it can get shorter after the first two times. */
export function timesHeard(key: string): number {
  const p = get().profile;
  if (!p) return 0;
  const n = p.heard[key] ?? 0;
  p.heard[key] = n + 1;
  void db.profiles.update(p.id, { heard: { ...p.heard } });
  return n;
}

export const appLang = () => get().profile?.settings.appLang ?? 'en-IN';
export const promptLang = () => menuLang(appLang());
export const t = (key: Key, params?: Params) => translate(appLang(), key, params);
export const stateText = (id: StateId, params?: Params) => { const a = t(stateKey(id, 't'), params), b = t(stateKey(id, 'b'), params); return `${a}${/[.?!।]$/.test(a) ? '' : appLang() === 'hi-IN' ? '।' : '.'} ${b}`; };
export function useT() {
  const lang = useApp((s) => s.profile?.settings.appLang ?? 'en-IN');
  return (key: Key, params?: Params) => translate(lang, key, params);
}

/** For screen readers. Used when Panna is not speaking the same words aloud, so the two never talk over each other. */
export function announce(text: string) {
  set({ live: '' });
  setTimeout(() => set({ live: text }), 60);
}

let toastN = 0, toastTimer: ReturnType<typeof setTimeout>;
export function toast(state: StateId, o: { params?: Params; undo?: () => void; action?: () => void; quiet?: boolean } = {}) {
  clearTimeout(toastTimer);
  set({ toast: { id: ++toastN, state, params: o.params, undo: o.undo, action: o.action } });
  if (!o.quiet) announce(stateText(state, o.params));
  toastTimer = setTimeout(() => set({ toast: null }), o.action ? 12000 : 5000);
}
export const closeToast = () => { clearTimeout(toastTimer); set({ toast: null }); };

export const confirm = (state: StateId, params?: Params) => new Promise<boolean>((resolve) => {
  get().ask?.resolve(false);
  set({ ask: { state, params, resolve: (yes) => { set({ ask: null }); resolve(yes); } } });
});

addEventListener('offline', () => { set({ online: false, banner: 'offline' }); announce(stateText('offline')); });
addEventListener('online', () => {
  set((s) => ({ online: true, banner: s.banner === 'offline' ? null : s.banner, voice: 'sarvam' }));
  toast('online');
});
