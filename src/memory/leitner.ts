/** Cards come back 1, 3, 7 and 21 days later. */
export const GAPS = [1, 3, 7, 21];
export type Mark = 'yes' | 'partly' | 'no';

/** Midnight at the start of the day `days` from now, so "tomorrow" means tomorrow morning. */
export function dayFrom(now: number, days: number): number {
  const d = new Date(now);
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() + days);
  return d.getTime();
}

export interface Schedule { box: number; due: number; done?: boolean }

export function schedule(card: Schedule, mark: Mark, now: number): Schedule {
  if (mark === 'no') return { box: 0, due: dayFrom(now, GAPS[0]), done: false };
  if (mark === 'partly') return { box: card.box, due: dayFrom(now, 1), done: false };
  const box = card.box + 1;
  if (box >= GAPS.length) return { box: GAPS.length, due: Number.MAX_SAFE_INTEGER, done: true };
  return { box, due: dayFrom(now, GAPS[box]), done: false };
}

export const isDue = (c: Schedule, now: number) => !c.done && c.due <= now;
