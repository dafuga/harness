import { inspect, isDeepStrictEqual } from 'node:util';
import { isResponseData, makeResponse } from './callRowResponse';
import type { MarkerKind, ValueContext, Comparison, ResponseData } from './callRowValues.types';

/** Single-key objects that stand for a value JSON cannot hold. README "Call rows" lists them. */
export const MARKERS = [
	'$fake',
	'$ref',
	'$undefined',
	'$bytes',
	'$date',
	'$url',
	'$response'
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isMarkerKey(key: string): key is MarkerKind {
	return (MARKERS as readonly string[]).includes(key);
}

const shapes: Record<MarkerKind, (raw: unknown) => boolean> = {
	$fake: (raw) => typeof raw === 'string' && raw.length > 0,
	$ref: (raw) => typeof raw === 'string' && /^[A-Za-z_$][\w$]*(\.[\w$-]+)*$/.test(raw),
	$undefined: (raw) => raw === true,
	$bytes: (raw) =>
		Array.isArray(raw) && raw.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255),
	$date: (raw) => typeof raw === 'string' && !Number.isNaN(Date.parse(raw)),
	$url: (raw) => typeof raw === 'string' && URL.canParse(raw),
	$response: isResponseData
};

export function markerOf(value: unknown): { kind: MarkerKind; raw: unknown } | null {
	if (!isRecord(value)) return null;
	const keys = Object.keys(value);
	if (keys.length !== 1 || !isMarkerKey(keys[0])) return null;
	return { kind: keys[0], raw: value[keys[0]] };
}

/** Calls `visit` for every marker in the data and returns the first malformed marker, if any. */
export function scanMarkers(
	value: unknown,
	visit: (kind: MarkerKind, raw: unknown) => void
): string | null {
	if (Array.isArray(value)) {
		return value.map((item) => scanMarkers(item, visit)).find((fault) => fault) ?? null;
	}
	if (!isRecord(value)) return null;
	const marker = markerOf(value);
	if (marker) {
		if (!shapes[marker.kind](marker.raw)) return `Malformed ${marker.kind} marker.`;
		visit(marker.kind, marker.raw);
		return null;
	}
	const stray = Object.keys(value).find(isMarkerKey);
	if (stray) return `${stray} must be the only key of its object.`;
	return scanMarkers(Object.values(value), visit);
}

const builders: Record<MarkerKind, (raw: unknown, context: ValueContext) => unknown> = {
	$fake: (raw, context) => context.fake(String(raw)),
	$ref: (raw, context) => context.ref(String(raw)),
	$undefined: () => undefined,
	$bytes: (raw) => Uint8Array.from(raw as number[]),
	$date: (raw) => new Date(String(raw)),
	$url: (raw) => new URL(String(raw)),
	$response: (raw) => makeResponse(raw as ResponseData)
};

/** Turns row data into the real value: plain JSON stays as it is, markers become what they name. */
export function materialize(value: unknown, context: ValueContext): unknown {
	if (Array.isArray(value)) return value.map((item) => materialize(item, context));
	if (!isRecord(value)) return value;
	const marker = markerOf(value);
	if (marker) return builders[marker.kind](marker.raw, context);
	return Object.fromEntries(
		Object.entries(value).map(([key, item]) => [key, materialize(item, context)])
	);
}

export function readPath(root: unknown, path: string[]): unknown {
	let current = root;
	for (const key of path) {
		if (current === null || current === undefined) return undefined;
		current = (current as Record<string, unknown>)[key];
	}
	return current;
}

function unstatableObject(value: object, path: Set<unknown>): string | null {
	if (value instanceof Date || Object.getPrototypeOf(value) === Uint8Array.prototype) return null;
	const proto: unknown = Object.getPrototypeOf(value);
	if (proto !== Object.prototype && proto !== Array.prototype) {
		const owner = (value as { constructor?: { name?: string } }).constructor?.name;
		return `an instance of ${owner ?? 'an unnamed class'}`;
	}
	if (path.has(value)) return 'a circular reference';
	path.add(value);
	const found = Object.values(value)
		.map((item) => unstatable(item, path))
		.find((reason) => reason);
	path.delete(value);
	return found ?? null;
}

/** Names the first thing in `value` that row data cannot state exactly, or null when all of it can. */
export function unstatable(value: unknown, path = new Set<unknown>()): string | null {
	if (value === null || value === undefined) return null;
	if (typeof value === 'string' || typeof value === 'boolean') return null;
	if (typeof value === 'number') return Number.isFinite(value) ? null : `the number ${value}`;
	if (typeof value !== 'object') return `a ${typeof value}`;
	return unstatableObject(value, path);
}

export function show(value: unknown): string {
	const printed = inspect(value, { depth: 4, breakLength: Infinity });
	return printed.length > 300 ? `${printed.slice(0, 300)}...` : printed;
}

/** Deep strict equality; a mismatch also says whether row data could have stated the actual value. */
export function compareExact(actual: unknown, expected: unknown): Comparison {
	if (isDeepStrictEqual(actual, expected)) return { equal: true };
	return { equal: false, unstatable: unstatable(actual) };
}
