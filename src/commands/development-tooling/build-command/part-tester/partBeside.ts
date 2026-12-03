// @harness-uid u_kw7hf3onif
import type { DesignBox, PartRows } from '../buildPartRows.types';
import { placedRows, rowLabel } from './partOrder';
import type { RowFailure } from './partTester.types';
import type { Edges, PageSight } from './partVisibility.types';

const most = 12;
const round = Math.round;
const check = 'beside' as const;

/** Design boxes on one line: they overlap in height by at least half the smaller one. */
function sameLine(a: DesignBox, b: DesignBox) {
	const shared = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
	return shared > 0 && shared >= Math.min(a.height, b.height) / 2;
}

const spans = (edges: Edges) =>
	`x ${round(edges[0])} to ${round(edges[2])} at y ${round(edges[1])}`;

/**
 * Pure: side by side against the design. Two rows whose design boxes share a line, one ending
 * where or before the other starts, keep that order in the built part: the left one ends at or
 * before the start of the right one, within 2px. Only rows the page shows exactly once take part.
 */
export function besideFailures(wanted: PartRows, sight: PageSight, viewport: string) {
	const placed = placedRows(wanted.rows, sight.rows);
	const failures: RowFailure[] = [];
	const told = new Set<string>();
	for (const left of placed)
		for (const right of placed) {
			const a = left.row.box;
			if (a.x + a.width > right.row.box.x || !sameLine(a, right.row.box)) continue;
			if (left.edges[2] <= right.edges[0] + 2) continue;
			// An element can be both a text row and a control row: one pair of elements, one line.
			const row = `${left.row.id}|${right.row.id}`;
			if (left.row.id === right.row.id || told.has(row)) continue;
			told.add(row);
			failures.push({
				...{ row, check, viewport },
				expected: `${rowLabel(left.row)} left of ${rowLabel(right.row)}, on one line as the design has them`,
				seen: `${rowLabel(left.row)} spans ${spans(left.edges)}, ${rowLabel(right.row)} spans ${spans(right.edges)}`
			});
		}
	return failures.slice(0, most);
}

/** The box around some design boxes; null when there are none. */
function around(boxes: DesignBox[]): DesignBox | null {
	if (!boxes.length) return null;
	const x = Math.min(...boxes.map((box) => box.x));
	const y = Math.min(...boxes.map((box) => box.y));
	const right = Math.max(...boxes.map((box) => box.x + box.width));
	const bottom = Math.max(...boxes.map((box) => box.y + box.height));
	return { x, y, width: right - x, height: bottom - y };
}

/** The left and right end of some built boxes; null when there are none. */
const ends = (all: Edges[]): [number, number] | null =>
	all.length
		? [Math.min(...all.map((edges) => edges[0])), Math.max(...all.map((edges) => edges[2]))]
		: null;

/**
 * Where the part starts and ends, in the design and as built; null when the two do not compare.
 * A component is rendered at its design width (`fitted`): its box against the box of what it
 * rendered. The page has no box and fills the browser as its artboard does: the box around its
 * rows stands for it on both sides. A section is rendered as wide as the browser, where its
 * rows spread and wrap as they never do in its crop, so its right end is not judged.
 */
function extents(wanted: PartRows, sight: PageSight, fitted: boolean) {
	const shown = sight.rows.flatMap((row) => (row.ok && row.edges ? [row.edges] : []));
	const whole = sight.built ? [sight.built] : [];
	const part = wanted.box ?? around(wanted.rows.map((row) => row.box));
	const built = ends(wanted.box ? whole : shown);
	return part && built && (fitted || !wanted.box) ? { part, built } : null;
}

/** A row the design ends at the part's right edge: right of its centre, a third of it at most. */
function atRightEnd(box: DesignBox, part: DesignBox) {
	const near = Math.max(8, part.width * 0.04);
	const gap = Math.abs(part.x + part.width - (box.x + box.width));
	return gap <= near && box.x > part.x + part.width / 2 && box.width <= part.width / 3;
}

/**
 * Pure: the right end against the design. A row the design ends at the right edge of the part
 * ends as near the right edge of what was built, give or take 8% of the built width (8px at
 * least). A design box wider than the built row may hold it anywhere, so that much more is
 * allowed. Only rows the page shows exactly once take part.
 */
export function rightEndFailures(
	wanted: PartRows,
	sight: PageSight,
	viewport: string,
	fitted: boolean
) {
	const compared = extents(wanted, sight, fitted);
	if (!compared) return [];
	const { part, built } = compared;
	const allowed = Math.max(8, (built[1] - built[0]) * 0.08);
	const failures = new Map<string, RowFailure>();
	for (const { row, edges } of placedRows(wanted.rows, sight.rows)) {
		const gap = Math.max(0, part.x + part.width - (row.box.x + row.box.width));
		const slack = Math.max(0, row.box.width - (edges[2] - edges[0]));
		const short = built[1] - edges[2];
		if (!atRightEnd(row.box, part) || short <= gap + allowed + slack) continue;
		// An element can be both a text row and a control row: one element, one line.
		if (failures.has(row.id)) continue;
		failures.set(row.id, {
			...{ row: row.id, check, viewport },
			expected: `${rowLabel(row)} at the right end, as the design has it`,
			seen: `it ends at x ${round(edges[2])}, ${round(short)}px before the right edge of what was built (x ${round(built[1])})`
		});
	}
	return [...failures.values()].slice(0, most);
}
