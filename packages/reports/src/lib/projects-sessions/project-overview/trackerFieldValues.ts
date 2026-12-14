// @harness-uid u_b4dchyutp5
import type { TrackerRunDetailValue as Value } from './projectOverviewTracker.types';
import { TrackerReadError } from './TrackerReadError';

/** @pure A list, or an error that names what was malformed. */
export function asList(value: Value, name: string): Value[] {
	if (!Array.isArray(value)) throw new TrackerReadError(`malformed tracker ${name}`);
	return value;
}

/** @pure An object, or an error that names what was malformed. */
export function asRecord(value: Value, name: string): Record<string, Value> {
	if (typeof value !== 'object' || value === null || Array.isArray(value)) {
		throw new TrackerReadError(`malformed tracker ${name}`);
	}
	return value as Record<string, Value>;
}

/** @pure Text that is not empty. */
export function requiredText(value: Value, name: string): string {
	if (typeof value !== 'string' || value.length === 0)
		throw new TrackerReadError(`malformed ${name}`);
	return value;
}

/** @pure Text that is not empty, or nothing. */
export function optionalText(value: Value, name: string): string | null | undefined {
	if (value === undefined || value === null) return value;
	return requiredText(value, name);
}

/** @pure True, false or nothing. */
export function optionalBoolean(value: Value, name: string): boolean | undefined {
	if (value === undefined) return undefined;
	if (typeof value !== 'boolean') throw new TrackerReadError(`malformed ${name}`);
	return value;
}

/** @pure A readable time, unchanged. */
export function requiredTime(value: Value, name: string): string {
	const text = requiredText(value, name);
	if (Number.isNaN(Date.parse(text))) throw new TrackerReadError(`malformed ${name}`);
	return text;
}

/** @pure A readable time, or nothing. */
export function optionalTime(value: Value, name: string): string | null | undefined {
	if (value === undefined || value === null) return value;
	return requiredTime(value, name);
}

/** @pure One of the allowed words. */
export function oneOf(value: Value, allowed: ReadonlySet<string>, name: string): string {
	const text = requiredText(value, name);
	if (!allowed.has(text)) throw new TrackerReadError(`unknown ${name}`);
	return text;
}
