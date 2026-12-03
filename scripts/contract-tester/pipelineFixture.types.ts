// @harness-uid u_a5tsnahw2t
import type { BrowserCheck, BrowserRowSpec } from './browserRowTypes';

export type Rec = Record<string, unknown>;

export type CheckMaker = (s: Rec, f: string) => BrowserCheck;

/** Result of mapping a pipeline fixture: the lane spec, or the reason a field cannot be mapped. */
export type FixtureMapping = { ok: true; spec: BrowserRowSpec } | { ok: false; reason: string };

export type Answers = Pick<BrowserRowSpec, 'callbacks' | 'returns' | 'resolves' | 'rejects'>;
