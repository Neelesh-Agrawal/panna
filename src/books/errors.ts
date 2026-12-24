import type { StateId } from '../strings/states';
export class ImportError extends Error { constructor(public state: StateId) { super(state); } }
export type Progress = (done: number, total: number) => void;
