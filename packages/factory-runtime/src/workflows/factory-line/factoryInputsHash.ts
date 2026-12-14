// @harness-uid u_pmj4i4xmds
import { createHash } from 'node:crypto';

/**
 * A stable sha-256 of what a step branch reads, so a resumed run can tell whether a receipt still applies.
 * Synchronous on purpose: an async digest would let time pass between a step's dependencies and its start.
 */
export function factoryInputsHash(key: string, inputs: unknown, item?: unknown): string {
	return createHash('sha256').update(stableJson({ key, inputs, item })).digest('hex');
}

export function stableJson(value: unknown): string {
	if (value === undefined) return 'null';
	if (value === null || typeof value !== 'object') return JSON.stringify(value) ?? 'null';
	if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
	const entries = Object.entries(value as Record<string, unknown>)
		.filter(([, entry]) => entry !== undefined)
		.sort(([a], [b]) => (a < b ? -1 : 1));
	return `{${entries.map(([name, entry]) => `${JSON.stringify(name)}:${stableJson(entry)}`).join(',')}}`;
}
