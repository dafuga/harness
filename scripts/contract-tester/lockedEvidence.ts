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
	if (typeof expected === 'string') {
		return (
			observed.name.length > 0 &&
			observed.message.length > 0 &&
			`${observed.name}: ${observed.message}` === expected
		);
	}
	if (typeof expected === 'object' && expected !== null) {
		const spec = expected as Record<string, unknown>;
		if (
			typeof spec.name !== 'string' ||
			spec.name.length === 0 ||
			typeof spec.message !== 'string'
		) {
			return false;
		}
		const keys = Object.keys(spec);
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
	const expectsThrow = evidence?.throws !== undefined && evidence?.throws !== false;
	if (expectsThrow) {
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
				reason: `Thrown error ${JSON.stringify(normalized)} did not match locked throws ${JSON.stringify(evidence.throws)} (must match exact class and message).`
			};
		}
		return { ok: true };
	}
	if (observedError !== undefined) {
		const normalized = normalizeError(observedError);
		return {
			ok: false,
			verdict: 'refused',
			reason: `Unexpected error thrown: ${normalized.name}: ${normalized.message}`
		};
	}

	if (!Array.isArray(evidence?.values) || evidence.values.length === 0) {
		return {
			ok: false,
			verdict: 'refused',
			reason: 'Locked evidence must provide non-empty expected values.'
		};
	}
	if (!isDeepStrictEqual(observedValues, evidence.values)) {
		return {
			ok: false,
			verdict: 'refused',
			reason: `Observed values ${JSON.stringify(observedValues)} did not exactly equal locked values ${JSON.stringify(evidence.values)}.`
		};
	}

	return { ok: true };
}
