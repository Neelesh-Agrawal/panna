import type { Key } from './en';

export type Tone = 'info' | 'good' | 'warn' | 'bad';
export type StateKind = 'Permission' | 'Empty' | 'Loading' | 'Success' | 'Confirm' | 'Alert' | 'Voice' | 'Camera' | 'File' | 'Network' | 'Playback' | 'Device';
type IconName = 'mic' | 'camera' | 'book' | 'ribbon' | 'check' | 'search' | 'pencil' | 'warn' | 'offline' | 'file' | 'lock' | 'moon' | 'headphones' | 'trash' | 'page' | 'info' | 'question' | 'speaker' | 'device';

const s = <const T extends Record<string, [StateKind, Tone, IconName]>>(x: T) => x;

/** Every state in PLAN.md section 4b, in one place. The words are in strings/, under st.<id>. */
export const STATES = s({
  micAsk: ['Permission', 'info', 'mic'], cameraAsk: ['Permission', 'info', 'camera'], micBlocked: ['Permission', 'bad', 'mic'], cameraBlocked: ['Permission', 'bad', 'camera'],
  noBooks: ['Empty', 'info', 'book'], noChapters: ['Empty', 'info', 'page'], nothingSaved: ['Empty', 'info', 'ribbon'], caughtUp: ['Empty', 'good', 'check'], noResults: ['Empty', 'info', 'search'],
  importing: ['Loading', 'info', 'book'], readingScan: ['Loading', 'info', 'page'], thinking: ['Loading', 'info', 'pencil'], slow: ['Loading', 'info', 'pencil'], translating: ['Loading', 'info', 'pencil'],
  bookAdded: ['Success', 'good', 'book'], saved: ['Success', 'good', 'ribbon'], removed: ['Success', 'info', 'trash'], cardMade: ['Success', 'good', 'pencil'], chapterEnd: ['Success', 'good', 'page'], bookEnd: ['Success', 'good', 'book'],
  deleteBook: ['Confirm', 'bad', 'trash'], clearProfile: ['Confirm', 'bad', 'trash'], stopTell: ['Confirm', 'warn', 'question'], switchReader: ['Confirm', 'info', 'question'],
  didYouMean: ['Alert', 'info', 'question'], storage: ['Alert', 'warn', 'device'], reviewDue: ['Alert', 'info', 'pencil'], longBook: ['Alert', 'warn', 'page'],
  heardNothing: ['Voice', 'info', 'mic'], notUnderstood: ['Voice', 'warn', 'mic'], noMic: ['Voice', 'bad', 'mic'], noVoice: ['Voice', 'warn', 'speaker'],
  cutTop: ['Camera', 'warn', 'camera'], cutBottom: ['Camera', 'warn', 'camera'], cutLeft: ['Camera', 'warn', 'camera'], cutRight: ['Camera', 'warn', 'camera'], dark: ['Camera', 'warn', 'camera'], blurry: ['Camera', 'warn', 'camera'], noText: ['Camera', 'warn', 'page'], threeTries: ['Camera', 'info', 'page'], scanFailed: ['Camera', 'bad', 'page'],
  fileType: ['File', 'bad', 'file'], fileBig: ['File', 'bad', 'file'], pdfPassword: ['File', 'bad', 'lock'], epubLocked: ['File', 'bad', 'lock'], fileBroken: ['File', 'bad', 'file'],
  offline: ['Network', 'warn', 'offline'], online: ['Network', 'good', 'check'], busy: ['Network', 'warn', 'offline'], deviceVoice: ['Network', 'warn', 'speaker'], noKey: ['Network', 'warn', 'offline'],
  tapToStart: ['Playback', 'info', 'headphones'], interrupted: ['Playback', 'info', 'headphones'],
  oldBrowser: ['Device', 'warn', 'device'],
  voiceShort: ['Voice', 'warn', 'mic'], voiceQuiet: ['Voice', 'warn', 'mic'], voiceSaved: ['Success', 'good', 'check'], deleteVoice: ['Confirm', 'bad', 'trash'], ownVoiceFailed: ['Network', 'warn', 'speaker'],
});
export type StateId = keyof typeof STATES;
export const stateKey = (id: StateId, part: 't' | 'b' | 'a') => `st.${id}.${part}` as Key;
