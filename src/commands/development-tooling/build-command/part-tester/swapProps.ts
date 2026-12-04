// @harness-uid u_kw7hf3onif
import type { PropLeaf, PropMarker } from './partTester.types';

const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();
const shows = (value: unknown): value is string | number =>
	typeof value === 'number' ? Number.isFinite(value) : typeof value === 'string' && !!tidy(value);

/** Pure: every text and number inside example props, with the path that reaches it. */
export function propLeaves(value: unknown, path = 'example'): PropLeaf[] {
	if (shows(value)) return [{ path, value: tidy(String(value)) }];
	if (Array.isArray(value))
		return value.flatMap((item, index) => propLeaves(item, `${path}[${index}]`));
	if (value && typeof value === 'object')
		return Object.entries(value).flatMap(([key, item]) => propLeaves(item, `${path}.${key}`));
	return [];
}

/**
 * Pure: the example props with every shown text and number replaced by a marker of its own.
 * A text becomes a word no design holds; a number becomes a number no example value uses.
 */
export function swapProps(example: unknown, shown: Set<string>) {
	const used = new Set(propLeaves(example).map((leaf) => leaf.value));
	const markers: PropMarker[] = [];
	let next = 211;
	const swap = (value: unknown, path: string): unknown => {
		// An example snippet draws caller-owned content. Leave an empty callable in its place.
		if (typeof value === 'function') return () => undefined;
		if (Array.isArray(value)) return value.map((item, index) => swap(item, `${path}[${index}]`));
		if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype)
			return Object.fromEntries(
				Object.entries(value).map(([key, item]) => [key, swap(item, `${path}.${key}`)])
			);
		if (!shows(value) || !shown.has(path)) return value;
		while (used.has(String(next))) next += 1;
		const marker = typeof value === 'number' ? String(next) : `Swapped${next}q`;
		next += 1;
		markers.push({ path, value: tidy(String(value)), marker });
		return typeof value === 'number' ? Number(marker) : marker;
	};
	return { props: swap(example, 'example') as Record<string, unknown>, markers };
}
