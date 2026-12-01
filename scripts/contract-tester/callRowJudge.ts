import { isDeepStrictEqual } from 'node:util';
import type { FakeBook } from './callRowFakes';
import type { CallOutcome, InvokeSpec, Observation } from './callRowSchema';
import { compareExact, materialize, readPath, show, type ValueContext } from './callRowValues';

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

function refused(reason: string): CallOutcome {
	return { verdict: 'refused', stage: 'assertion', reason };
}

function describeError(error: unknown): string {
	const message = readPath(error, ['message']);
	if (typeof error !== 'object' || error === null || typeof message !== 'string')
		return show(error);
	const owner = (error as { constructor?: { name?: string } }).constructor?.name ?? 'object';
	return `${owner} with message ${JSON.stringify(message)}`;
}

/** A value that differs is refused, unless row data could not have stated the actual value at all. */
function difference(label: string, actual: unknown, expected: unknown): CallOutcome | null {
	const compared = compareExact(actual, expected);
	if (compared.equal) return null;
	const seen = `${label} was ${show(actual)}, not ${show(expected)}`;
	if (!compared.unstatable) return refused(`${seen}.`);
	const reason = `${seen}; it holds ${compared.unstatable}, which row data cannot state exactly.`;
	return { verdict: 'not-expressible', stage: 'assertion', reason };
}

async function checkThrow({ spec, observed, findClass }: JudgeInput): Promise<CallOutcome | null> {
	const expected = spec.expect.throws;
	if (!expected) return null;
	const ctor = await findClass(expected.class, expected.file);
	if (!ctor && expected.file) {
		const reason = `Cannot resolve error class ${expected.class} from the file the row names.`;
		return { verdict: 'not-expressible', stage: 'bind/setup', reason };
	}
	if (!ctor) {
		return refused(
			`Error class ${expected.class} is not exported by the unit's files and is not a built-in error.`
		);
	}
	const error = observed.value;
	const exact = error instanceof ctor && Object.getPrototypeOf(error) === ctor.prototype;
	if (exact && readPath(error, ['message']) === expected.message) return null;
	const wanted = `${expected.class} with message ${JSON.stringify(expected.message)}`;
	const note = exact ? '' : ' The thrown value is not an instance of exactly that class.';
	return refused(`The call threw ${describeError(error)}; the row expects ${wanted}.${note}`);
}

function checkReturn({ spec, observed, context }: JudgeInput): CallOutcome | null {
	if (!Object.hasOwn(spec.expect, 'returns')) return null;
	return difference('The result', observed.value, materialize(spec.expect.returns, context));
}

function applyTest(value: unknown, test: Observation['test'], context: ValueContext): unknown {
	if (test === undefined) return value;
	if (test === 'defined') return value !== undefined && value !== null;
	if (test === 'nonEmptyString') return typeof value === 'string' && value.length > 0;
	return isDeepStrictEqual(value, materialize(test.equalTo, context));
}

function checkObservations({ spec, observed, fakes, context }: JudgeInput): CallOutcome | null {
	const roots = {
		result: observed.threw ? undefined : observed.value,
		error: observed.threw ? observed.value : undefined,
		fakes: fakes.state()
	};
	for (const item of spec.expect.observe ?? []) {
		const actual = applyTest(readPath(roots, item.value.split('.')), item.test, context);
		const label = item.test === undefined ? item.value : `The test on ${item.value}`;
		const failed = difference(label, actual, materialize(item.equals, context));
		if (failed) return failed;
	}
	return null;
}

export function expectsThrow(expect: InvokeSpec['expect']): boolean {
	const onError = (expect.observe ?? []).some(({ value }) => /^error(\.|$)/.test(value));
	return expect.throws !== undefined || onError;
}

/** The call must end the way the row says: with a result, or with a thrown error. */
function checkEnding({ spec, observed }: JudgeInput): CallOutcome | null {
	if (observed.threw === expectsThrow(spec.expect)) return null;
	if (observed.threw) {
		return refused(`The call threw ${describeError(observed.value)}; the row expects a result.`);
	}
	return refused(`The call returned ${show(observed.value)}; the row expects it to throw.`);
}

/** Decides the row from what the call did. Proven only when every stated expectation holds exactly. */
export async function judgeCall(input: JudgeInput): Promise<CallOutcome> {
	const failed =
		input.fakes.problem() ??
		checkEnding(input) ??
		(await checkThrow(input)) ??
		checkReturn(input) ??
		checkObservations(input);
	if (failed) return failed;
	const how = input.observed.threw ? 'threw' : 'returned';
	return { verdict: 'proven', reason: `The call ${how} exactly what the row states.` };
}
