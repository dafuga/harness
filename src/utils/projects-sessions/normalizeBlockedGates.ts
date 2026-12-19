// @harness-uid u_dv4lnm54rz
import { trackerItemError } from './trackerItemError';
import type { TrackerItemValue } from './normalizeTrackerItemFields.types';

const itemRefPattern = /^[a-z0-9]{6,10}$/;

/** Parse stored JSON or array/comma-separated gate refs into a deduplicated lowercase list. */
export function parseBlockedGates(value: string | readonly string[] | null | undefined): string[] {
	if (value == null || value === '') return [];
	if (Array.isArray(value)) return uniqueRefs(value);
	if (typeof value !== 'string') return [];
	const trimmed = value.trim();
	if (!trimmed) return [];
	if (trimmed.startsWith('[')) {
		try {
			const parsed = JSON.parse(trimmed);
			return Array.isArray(parsed) ? uniqueRefs(parsed) : [];
		} catch {
			return [];
		}
	}
	return uniqueRefs(trimmed.split(','));
}

/** Validate and normalize later-gate item refs for storage as JSON text (or null when empty). */
export function normalizeBlockedGates(value: TrackerItemValue): string | null {
	if (value === null || value === '') return null;
	const raw = rawGateList(value);
	const refs: string[] = [];
	for (const entry of raw) {
		const ref = String(entry).trim().toLowerCase();
		if (!ref) continue;
		if (!itemRefPattern.test(ref))
			throw trackerItemError(
				'blocked_gates entries must be item ids or prefixes: 6 to 10 letters or digits'
			);
		if (!refs.includes(ref)) refs.push(ref);
	}
	return refs.length ? JSON.stringify(refs) : null;
}

function rawGateList(value: TrackerItemValue): unknown[] {
	if (Array.isArray(value)) return value;
	if (typeof value !== 'string')
		throw trackerItemError('blocked_gates must be an array or comma-separated list of item ids');
	const trimmed = value.trim();
	if (!trimmed) return [];
	if (trimmed.startsWith('[')) {
		try {
			const parsed = JSON.parse(trimmed);
			if (Array.isArray(parsed)) return parsed;
		} catch {
			throw trackerItemError('blocked_gates JSON must be an array of item ids');
		}
	}
	return trimmed.split(',');
}

function uniqueRefs(entries: readonly unknown[]): string[] {
	const refs: string[] = [];
	for (const entry of entries) {
		const ref = String(entry).trim().toLowerCase();
		if (ref && itemRefPattern.test(ref) && !refs.includes(ref)) refs.push(ref);
	}
	return refs;
}
