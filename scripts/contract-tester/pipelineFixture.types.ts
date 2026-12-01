import type { BrowserCheck, BrowserRowSpec } from './browserRowTypes';

export type Rec = Record<string, unknown>;

export type CheckMaker = (s: Rec, f: string) => BrowserCheck;

/** Result of mapping a pipeline fixture: the lane spec, or the reason a field cannot be mapped. */
export type FixtureMapping = { ok: true; spec: BrowserRowSpec } | { ok: false; reason: string };

export type Answers = Required<
	Pick<BrowserRowSpec, 'callbacks' | 'returns' | 'resolves' | 'rejects'>
> &
	Pick<BrowserRowSpec, 'pending'>;

/** What the answers mapped so far have claimed: their names, and a scratch copy of the props. */
export interface AnswerScope {
	seen: Set<string>;
	props: Record<string, unknown>;
}
