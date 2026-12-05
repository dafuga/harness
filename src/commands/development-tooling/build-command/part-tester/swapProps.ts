// @harness-uid u_kw7hf3onif
import type { ContractRow } from '../buildPartRows.types';
import type { PropLeaf, PropMarker, RowFailure } from './partTester.types';
import { valuePattern } from './partVisibility';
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

/**
 * Pure: the swapped props whose change the swap render does not show. Props that share one
 * example value cannot be told apart in the example render: the value was shown `times` times
 * there, so at most that many of them must show their change, and one that is hidden at this
 * screen size is not asked for. Without the count every prop must, as before.
 */
export function unshownSwaps(
	markers: PropMarker[],
	after: string[],
	times: Map<string, number | undefined>,
	viewport: string
): RowFailure[] {
	const sharing = new Map<string, number[]>();
	markers.forEach(({ value }, at) => sharing.set(value, [...(sharing.get(value) ?? []), at]));
	return [...sharing.values()].flatMap((group) => {
		const unseen = group.filter((at) => !after[at]).map((at) => markers[at]);
		const shown = times.get(markers[group[0]].path) ?? group.length;
		const owed = Math.min(group.length, shown) - (group.length - unseen.length);
		if (owed <= 0) return [];
		// Fewer are owed than are unseen: any of them could be the one, so they are named together.
		const told = owed < unseen.length ? [unseen] : unseen.map((one) => [one]);
		return told.map((props): RowFailure => {
			const paths = props.map((prop) => prop.path).join(' or ');
			return {
				...{ row: props[0].path, check: 'swap', viewport },
				expected: `the value passed as ${paths} is shown (the example "${props[0].value}" was)`,
				seen: `the changed value of ${paths} is not visible`
			};
		});
	});
}

/**
 * Pure: by prop path, how many times its example value is shown by itself: the times the page
 * saw it, less those inside a longer example value that holds it as whole words. "review" seen
 * only in the title "Review request" is the title's text, not a showing of a style prop. A longer
 * value counts for what it shows by itself too, so a word in a text in a longer text is taken
 * off once. `how` says how each value is shown: as text, or only as a control's name. Undefined
 * where the page did not count.
 */
export function ownShowings(leaves: PropLeaf[], times: (number | undefined)[], how: string[]) {
	const seen = new Map(leaves.map((leaf, at) => [leaf.value, times[at]]));
	// A text can lie only inside a text, a control's name only inside a name: like is taken off like.
	const kind = new Map(leaves.map((leaf, at) => [leaf.value, how[at]]));
	const longest = [...seen.keys()].sort((one, other) => other.length - one.length);
	const own = new Map<string, number | undefined>();
	for (const value of longest) {
		const all = new RegExp(valuePattern(value).source, 'giu');
		const inside = longest
			.filter((longer) => longer.length > value.length && kind.get(longer) === kind.get(value))
			.reduce((sum, longer) => sum + (own.get(longer) ?? 0) * (longer.match(all)?.length ?? 0), 0);
		const shown = seen.get(value);
		own.set(value, shown === undefined ? undefined : Math.max(0, shown - inside));
	}
	return new Map(leaves.map((leaf) => [leaf.path, own.get(leaf.value)]));
}
