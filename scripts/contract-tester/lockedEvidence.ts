import { isDeepStrictEqual } from 'node:util';
import type { LockedEvidence } from './shadowTypes';

export type EvidenceCheckOutcome = { ok: true } | { ok: false; verdict: 'refused'; reason: string };

interface ErrorShape {
	name: string;
	message: string;
	code?: unknown;
}

function normalizeError(err: unknown): ErrorShape {
	if (err instanceof Error) {
		const code = (err as Error & { code?: unknown }).code;
		return { name: err.name, message: err.message, ...(code !== undefined ? { code } : {}) };
	}
	if (typeof err === 'object' && err !== null) {
		const rec = err as Record<string, unknown>;
		return {
			name: typeof rec.name === 'string' ? rec.name : 'Error',
			message: typeof rec.message === 'string' ? rec.message : String(err),
			...(rec.code !== undefined ? { code: rec.code } : {})
		};
	}
	return { name: 'Error', message: String(err) };
}

function matchesExpectedThrow(observed: ErrorShape, expected: unknown): boolean {
	if (typeof expected === 'boolean') return expected;
	if (typeof expected === 'string') {
		return (
			observed.message === expected ||
			observed.name === expected ||
			`${observed.name}: ${observed.message}` === expected
		);
	}
	if (typeof expected === 'object' && expected !== null) {
		const spec = expected as Record<string, unknown>;
		const keys = Object.keys(spec);
		if (keys.length === 0) return false;
		return keys.every((key) =>
			isDeepStrictEqual((observed as unknown as Record<string, unknown>)[key], spec[key])
		);
	}
	return false;
}

export function verifyLockedEvidence(
	observedValues: unknown[],
	observedError: unknown,
	evidence?: LockedEvidence
): EvidenceCheckOutcome {
	if (evidence?.throws !== undefined) {
		if (observedError === undefined) {
			return {
				ok: false,
				verdict: 'refused',
				reason: `Expected thrown error ${JSON.stringify(evidence.throws)}, but no error was thrown.`
			};
		}
		const normalized = normalizeError(observedError);
		if (!matchesExpectedThrow(normalized, evidence.throws)) {
			return {
				ok: false,
				verdict: 'refused',
				reason: `Thrown error ${JSON.stringify(normalized)} did not match locked throws ${JSON.stringify(evidence.throws)}.`
			};
		}
	} else if (observedError !== undefined) {
		const normalized = normalizeError(observedError);
		return {
			ok: false,
			verdict: 'refused',
			reason: `Unexpected error thrown: ${normalized.name}: ${normalized.message}`
		};
	}

	if (Array.isArray(evidence?.values) && evidence.values.length > 0) {
		for (const expected of evidence.values) {
			const matched = observedValues.some((actual) => isDeepStrictEqual(actual, expected));
			if (!matched) {
				return {
					ok: false,
					verdict: 'refused',
					reason: `Locked value ${JSON.stringify(expected)} did not match any observed value ${JSON.stringify(observedValues)}.`
				};
			}
		}
	}

	return { ok: true };
}
