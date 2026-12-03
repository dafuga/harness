// @harness-uid u_tsg2cv5p5c
import type { CallOutcome, ScriptedError } from './callRowSchema.types';

export interface FakeTools {
	/** Row data to a real value. */
	value(data: unknown): unknown;
	/** A fresh instance of a scripted error. */
	error(spec: ScriptedError): unknown;
}

export interface FakeBook {
	fn(name: string): (...args: unknown[]) => unknown;
	/** What each fake received, for `fakes.<name>.callCount` and `fakes.<name>.calls` paths. */
	state(): Record<string, { callCount: number; calls: unknown[][] }>;
	/** The first way the fakes were used that the row does not allow. */
	problem(): CallOutcome | null;
}
