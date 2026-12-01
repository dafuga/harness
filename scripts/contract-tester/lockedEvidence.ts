import { isDeepStrictEqual } from 'node:util';
import type { LockedEvidence } from './shadowTypes';

export type EvidenceCheckOutcome =
	| { ok: true }
	| { ok: false; verdict: 'refused' | 'not-expressible'; reason: string };

/**
 * An error observed in another realm (a child process or a page) whose class was checked there
 * against the real constructor. `classMatched` is null when that realm could not resolve the class.
 */
export interface CheckedErrorShape {
	checkedError: true;
	name: string;
	message: string;
	code?: unknown;
	classMatched: boolean | null;
}

export interface EvidenceOptions {
	/** Resolves an expected class name to its constructor (module export first, then built-in). */
	resolveClass?: (name: string) => unknown;
}

type ThrowMatch = 'match' | 'mismatch' | 'unverifiable';

const BUILTIN_ERRORS: Record<string, unknown> = {
	Error,
	TypeError,
	RangeError,
	SyntaxError,
	ReferenceError,
	EvalError,
	URIError,
	AggregateError
};

export function isCheckedError(err: unknown): err is CheckedErrorShape {
	return (
		typeof err === 'object' && err !== null && (err as CheckedErrorShape).checkedError === true
	);
}

/** The class name a locked `throws` value names, or null when it names none. */
export function expectedThrowName(expected: unknown): string | null {
	if (typeof expected === 'string') {
		const idx = expected.indexOf(': ');
		return idx > 0 ? expected.slice(0, idx) : null;
	}
	if (typeof expected === 'object' && expected !== null) {
		const name = (expected as Record<string, unknown>).name;
		return typeof name === 'string' && name.length > 0 ? name : null;
	}
	return null;
}

export function builtinErrorClass(name: string): unknown {
	return Object.hasOwn(BUILTIN_ERRORS, name) ? BUILTIN_ERRORS[name] : undefined;
}

function normalizeError(err: unknown): Record<string, unknown> & { name: string; message: string } {
	if (typeof err === 'object' && err !== null) {
		const rec = err as Record<string, unknown>;
		return {
			name: typeof rec.name === 'string' ? rec.name : '',
			message: typeof rec.message === 'string' ? rec.message : String(err),
			...(rec.code !== undefined ? { code: rec.code } : {})
		};
	}
	return { name: '', message: String(err) };
}

function fieldsMatch(observed: Record<string, unknown>, expected: unknown): boolean {
	if (typeof expected === 'string') {
		return `${String(observed.name)}: ${String(observed.message)}` === expected;
	}
	if (typeof expected !== 'object' || expected === null) return false;
	const spec = expected as Record<string, unknown>;
	if (typeof spec.message !== 'string') return false;
	return Object.keys(spec).every((key) => isDeepStrictEqual(observed[key], spec[key]));
}

function classMatch(err: unknown, name: string, options?: EvidenceOptions): ThrowMatch {
	if (isCheckedError(err)) {
		if (err.classMatched === null) return 'unverifiable';
		return err.classMatched ? 'match' : 'mismatch';
	}
	if (typeof err !== 'object' || err === null) return 'mismatch';
	const ctor = options?.resolveClass?.(name) ?? builtinErrorClass(name);
	if (typeof ctor !== 'function') return 'unverifiable';
	const proto = Object.getPrototypeOf(err);
	if (proto === ctor.prototype) return 'match';
	// A plain Error carrying another class's name may be a copy from another realm; never prove it.
	return proto === Error.prototype ? 'unverifiable' : 'mismatch';
}

function matchesExpectedThrow(err: unknown, expected: unknown, options?: EvidenceOptions) {
	const name = expectedThrowName(expected);
	const observed = normalizeError(err);
	if (!name || observed.name !== name || !fieldsMatch(observed, expected)) return 'mismatch';
	return classMatch(err, name, options);
}

export function verifyLockedEvidence(
	observedValues: unknown[],
	observedError: unknown,
	evidence?: LockedEvidence,
	options?: EvidenceOptions
): EvidenceCheckOutcome {
	const expected = evidence?.throws;
	if (expected !== undefined && expected !== null && expected !== false) {
		if (observedError === undefined) {
			const reason = `Expected thrown error ${JSON.stringify(expected)}, but no error was thrown.`;
			return { ok: false, verdict: 'refused', reason };
		}
		const observed = JSON.stringify(normalizeError(observedError));
		const match = matchesExpectedThrow(observedError, expected, options);
		if (match === 'unverifiable') {
			const reason = `Thrown error ${observed} names the locked class, but that class could not be resolved to check the real constructor.`;
			return { ok: false, verdict: 'not-expressible', reason };
		}
		if (match === 'mismatch') {
			const reason = `Thrown error ${observed} did not match locked throws ${JSON.stringify(expected)} (must match exact class and message).`;
			return { ok: false, verdict: 'refused', reason };
		}
		return { ok: true };
	}
	if (observedError !== undefined) {
		const shape = normalizeError(observedError);
		const reason = `Unexpected error thrown: ${shape.name}: ${shape.message}`;
		return { ok: false, verdict: 'refused', reason };
	}
	if (!Array.isArray(evidence?.values) || evidence.values.length === 0) {
		const reason = 'Locked evidence must provide non-empty expected values.';
		return { ok: false, verdict: 'refused', reason };
	}
	if (!isDeepStrictEqual(observedValues, evidence.values)) {
		const reason = `Observed values ${JSON.stringify(observedValues)} did not exactly equal locked values ${JSON.stringify(evidence.values)}.`;
		return { ok: false, verdict: 'refused', reason };
	}
	return { ok: true };
}
