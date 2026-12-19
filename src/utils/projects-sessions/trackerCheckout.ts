import { trackerItemError } from './trackerItemError';
import type { TrackerItemValue } from './normalizeTrackerItemFields.types';
import type { TrackerCheckoutSpec } from './trackerCheckout.types';

export type { TrackerCheckoutSpec } from './trackerCheckout.types';

const fullValues = new Set<unknown>([null, '', 'full', 'default']);

/** Normalize a task checkout specification into its stored JSON string, or null for a full worktree. */
export function normalizeTrackerCheckout(value: TrackerItemValue): string | null {
	if (fullValues.has(value)) return null;
	if (typeof value === 'string') return normalizeCheckoutString(value.trim());
	if (!value || typeof value !== 'object' || Array.isArray(value)) {
		throw trackerItemError('checkout must be full, none, or { mode: "sparse", paths: [...] }');
	}
	return normalizeCheckoutObject(value as Record<string, unknown>);
}

function normalizeCheckoutString(text: string): string | null {
	if (!text || text === 'full' || text === 'default') return null;
	if (text === 'none') return JSON.stringify({ mode: 'none' });
	if (text.startsWith('{')) {
		try {
			return normalizeCheckoutObject(JSON.parse(text) as Record<string, unknown>);
		} catch (error) {
			if (error instanceof Error && 'status' in error) throw error;
			throw trackerItemError('checkout JSON is invalid');
		}
	}
	throw trackerItemError('checkout must be full, none, or sparse with paths');
}

function normalizeCheckoutObject(record: Record<string, unknown>): string | null {
	if (record.mode === 'full') return null;
	if (record.mode === 'none') return JSON.stringify({ mode: 'none' });
	if (record.mode === 'sparse') {
		const paths = normalizeSparsePaths(record.paths);
		return JSON.stringify({ mode: 'sparse', paths });
	}
	throw trackerItemError('checkout mode must be full, none, or sparse');
}

export function normalizeSparsePaths(input: unknown): string[] {
	let raw: unknown[] | null = null;
	if (typeof input === 'string') raw = [input];
	else if (Array.isArray(input)) raw = input;
	if (!raw) throw trackerItemError('sparse checkout requires one or more relative paths');
	const seen = new Set<string>();
	const paths: string[] = [];
	for (const entry of raw) {
		if (typeof entry !== 'string') throw trackerItemError('sparse checkout paths must be strings');
		for (const part of entry.split(',')) {
			const clean = validateSparsePath(part);
			if (clean && !seen.has(clean)) {
				seen.add(clean);
				paths.push(clean);
			}
		}
	}
	if (!paths.length) throw trackerItemError('sparse checkout requires one or more relative paths');
	return paths;
}

function validateSparsePath(raw: string): string {
	const trimmed = raw.trim();
	if (!trimmed) return '';
	if (trimmed.includes('\0') || trimmed.includes('\\')) {
		throw trackerItemError(`invalid sparse checkout path "${trimmed}"`);
	}
	if (trimmed.startsWith('/')) {
		throw trackerItemError(`sparse checkout path must be relative: "${trimmed}"`);
	}
	const normalized = trimmed.replace(/^(?:\.\/)+/, '').replace(/\/+$/, '');
	if (!normalized || normalized === '.' || normalized.startsWith('-')) {
		throw trackerItemError(`invalid sparse checkout path "${trimmed}"`);
	}
	if (
		normalized.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')
	) {
		throw trackerItemError(`sparse checkout path cannot contain traversal segments: "${trimmed}"`);
	}
	return normalized;
}

export function trackerCheckout(raw: string | null | undefined): TrackerCheckoutSpec | undefined {
	return readTrackerCheckout(raw);
}

export function readTrackerCheckout(
	raw: string | null | undefined
): TrackerCheckoutSpec | undefined {
	if (!raw) return undefined;
	try {
		const parsed = JSON.parse(raw) as { mode?: unknown; paths?: unknown };
		if (parsed?.mode === 'none') return { mode: 'none' };
		if (parsed?.mode === 'sparse' && Array.isArray(parsed.paths) && parsed.paths.length > 0) {
			return {
				mode: 'sparse',
				paths: parsed.paths.filter((entry): entry is string => typeof entry === 'string')
			};
		}
	} catch {
		return undefined;
	}
	return undefined;
}

export function formatTrackerCheckout(
	checkout: TrackerCheckoutSpec | undefined
): string | undefined {
	if (!checkout) return undefined;
	return checkout.mode === 'none' ? 'none' : `sparse (${checkout.paths.join(', ')})`;
}
