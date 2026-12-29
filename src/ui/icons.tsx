import { ArrowLeft, Camera, Check, ChevronRight, CircleAlert, CircleHelp, CloudOff, Delete, Ellipsis, FileText, Gauge, Headphones, Info, Keyboard, Library, List, Lock, MicOff, Moon, Pause, Play, Plus, RotateCcw, Search, Settings, SkipBack, SkipForward, Smartphone, Trash2, Volume2, X, Languages, SpellCheck, Images, Ear, Footprints, Smile, Glasses, BookOpenText, Download, Clock, ArrowLeftRight, type LucideProps } from 'lucide-react';
import type { ReactNode } from 'react';

/** The brand marks are drawn for Panna; the rest come from one line set at the same 1.5px weight. */
const mark = (d: ReactNode) => (p: LucideProps) => <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" {...(p as object)}>{d}</svg>;
const Ribbon = mark(<path d="M7.5 3.5h9v17L12 16.4 7.5 20.5z" />);
const Page = mark(<><path d="M5.5 3.5h9l4 4v13h-13z" /><path d="M14.5 3.5v4h4M8.8 11.5h6.4M8.8 14.5h6.4M8.8 17.5h3.4" /></>);
const Book = mark(<><path d="M12 6.2C10 4.7 7 4.2 3.5 4.5v14c3.500-.3 6.500.2 8.500 1.700 2-1.500 5-2 8.500-1.700v-14C17 4.200 14 4.700 12 6.200z" /><path d="M12 6.200v14" /></>);
const Pencil = mark(<><path d="M4 20l1.100-4.300L16.600 4.200a1.600 1.600 0 012.300 0l.9.9a1.600 1.600 0 010 2.300L8.300 18.900z" /><path d="M14.600 6.200l3.200 3.200M5.100 15.700l3.200 3.200" /></>);
/** A voice as a pen line. */
const Mic = mark(<path d="M3 12.500c1.200 0 1.200-3.500 2.400-3.500s1.200 7.500 2.500 7.500S9.300 5 10.700 5s1.300 14 2.700 14 1.300-10.500 2.600-10.500 1.200 6 2.400 6 1.200-2 2.600-2" />);

const ICONS = {
  ribbon: Ribbon, page: Page, book: Book, pencil: Pencil, mic: Mic, camera: Camera, back: ArrowLeft, check: Check, right: ChevronRight, warn: CircleAlert, question: CircleHelp, offline: CloudOff, erase: Delete, more: Ellipsis, file: FileText,
  speed: Gauge, headphones: Headphones, info: Info, keyboard: Keyboard, library: Library, list: List, lock: Lock, micoff: MicOff, moon: Moon, pause: Pause, play: Play, plus: Plus, again: RotateCcw, search: Search, settings: Settings, prev: SkipBack, next: SkipForward,
  device: Smartphone, trash: Trash2, speaker: Volume2, close: X, languages: Languages, spell: SpellCheck, photos: Images,
  ear: Ear, walk: Footprints, smile: Smile, glasses: Glasses, open: BookOpenText, download: Download, clock: Clock, swap: ArrowLeftRight,
};
export type IconName = keyof typeof ICONS;
export function Icon({ name, className = '' }: { name: IconName; className?: string }) {
  const I = ICONS[name];
  return <I className={`icon ${className}`} strokeWidth={1.5} aria-hidden="true" focusable="false" />;
}
