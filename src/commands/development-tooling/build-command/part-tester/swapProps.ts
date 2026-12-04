// @harness-uid u_kw7hf3onif
import type { ContractRow } from '../buildPartRows.types';
import type { PropLeaf, PropMarker, RowFailure } from './partTester.types';
import type { PageSight } from './partVisibility.types';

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

/**
 * Pure: the own text of every row that also holds the text of elements drawn in its line, as the
 * row held it before those were read with it. Such a line is gone from the swap render as soon
 * as one of its elements changes, so its own text is looked for by itself: a label before a
 * count still comes from a prop. Wording that elements stand inside ("This is a ... decision.")
 * is never shown as one text, and so is not held.
 */
export function lineOwnTexts(rows: ContractRow[]): { id: string; value: string }[] {
	const held = new Set<string>();
	return rows.flatMap(({ id, kind, runs }) => {
		const value = tidy((runs ?? []).join(' '));
		if (kind !== 'text' || !/[\p{L}\p{N}]/u.test(value) || held.has(id)) return [];
		held.add(id);
		return [{ id, value }];
	});
}

const label = (row: ContractRow) =>
	row.kind === 'text' ? `text "${row.value}"` : `${row.role} "${row.value}"`;

/**
 * Pure: what the swap render still shows of the example: each row that is still there, and the
 * own text (`own`, looked for after the first `from` loose values) of a line that is gone only
 * because an element drawn in it changed.
 */
export function fixedContent(
	rows: ContractRow[],
	{ own, from }: { own: { id: string; value: string }[]; from: number },
	after: PageSight,
	viewport: string
): RowFailure[] {
	const failed = (row: string, what: string): RowFailure => ({
		...{ row, check: 'swap', viewport },
		expected: `${what} comes from a prop: gone once every example value changed`,
		seen: 'still there with different props, so it is fixed content'
	});
	const kept = rows.flatMap((row, at) => (after.rows[at].ok ? [failed(row.id, label(row))] : []));
	const there = new Set(kept.map((failure) => failure.row));
	const labels = own.flatMap(({ id, value }, at) =>
		after.values[from + at] === 'text' && !there.has(id)
			? [failed(id, `its own text "${value}"`)]
			: []
	);
	return [...kept, ...labels];
}
