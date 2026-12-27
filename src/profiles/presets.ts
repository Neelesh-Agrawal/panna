import type { Lang } from '../books/lang';

export type ProfileKind = 'listen' | 'busy' | 'child' | 'elder' | 'learner';
export const KINDS: ProfileKind[] = ['listen', 'busy', 'child', 'elder', 'learner'];
export interface Settings {
  appLang: Lang; rate: number; text: 1 | 2 | 3; theme: 'auto' | 'day' | 'night'; contrast: boolean; voice: 'narration' | 'warm';
  headphone: 'talk' | 'pause'; atEnd: 'ask' | 'continue'; prompts: boolean; sounds: boolean;
  /** Read books in this loved one's voice (an id in db.voices), or in Panna's narrator when unset. */
  ownVoice?: string | null;
}

const base: Settings = { appLang: 'en-IN', rate: 1, text: 1, theme: 'auto', contrast: false, voice: 'narration', headphone: 'talk', atEnd: 'ask', prompts: false, sounds: true };
export const PRESETS: Record<ProfileKind, Settings> = {
  listen: { ...base, prompts: true, text: 2 },
  busy: { ...base },
  child: { ...base, rate: 0.9, text: 2, voice: 'warm' },
  elder: { ...base, rate: 0.85, text: 3, voice: 'warm', prompts: true },
  learner: { ...base, rate: 0.95, text: 2 },
};
export const SPEEDS = [0.75, 0.85, 1, 1.15, 1.25, 1.5, 1.75, 2];

/** Bulbul v4 Flash speakers, from https://docs.sarvam.ai/api-reference/text-to-speech/convert. Odia speaker IDs use "or". */
const VOICES: Record<Lang, { narration: string; warm: string; child?: string }> = {
  'hi-IN': { narration: 'roopa_hi_narration', warm: 'suman_hi_companion', child: 'ritu_hi_kids' },
  'en-IN': { narration: 'shubh_en_audiobook', warm: 'aparna_en_companion', child: 'nupur_en_kids' },
  'bn-IN': { narration: 'roopa_bn_conversational', warm: 'arnab_bn_conversation' },
  'gu-IN': { narration: 'pooja_gu_conversational', warm: 'bhavik_gu_conversation' },
  'kn-IN': { narration: 'suchitra_kn_narration', warm: 'chaitra_kn_conversation' },
  'ml-IN': { narration: 'anagha_ml_companion', warm: 'nimisha_ml_companion' },
  'mr-IN': { narration: 'mrunal_mr_narration', warm: 'ishita_mr_conversational' },
  'od-IN': { narration: 'debasish_or_narration', warm: 'rashmita_or_companion' },
  'pa-IN': { narration: 'harpreet_pa_narration', warm: 'anand_pa_conversation' },
  'ta-IN': { narration: 'meenakshi_ta_narration', warm: 'gokul_ta_narration' },
  'te-IN': { narration: 'lavanya_te_narration', warm: 'sravani_te_companion' },
};
export function speakerFor(lang: Lang, kind: ProfileKind, voice: Settings['voice']): string {
  const v = VOICES[lang];
  return (kind === 'child' && voice === 'warm' && v.child) || v[voice];
}
