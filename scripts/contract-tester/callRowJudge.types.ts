// @harness-uid u_4kpc6qortt
import type { FakeBook } from './callRowFakes.types';
import type { InvokeSpec } from './callRowSchema.types';
import type { ValueContext } from './callRowValues.types';

export type Constructor = new (...args: unknown[]) => unknown;

/** How the judged call ended: `value` is what it returned, or what it threw. */
export interface Observed {
	threw: boolean;
	value: unknown;
}

export interface JudgeInput {
	spec: InvokeSpec;
	observed: Observed;
	fakes: FakeBook;
	context: ValueContext;
	/** The real class for a name: the named file's export, else a unit export, else a built-in. */
	findClass(name: string, file?: string): Promise<Constructor | undefined>;
}
