// @harness-uid u_kw7hf3onif
import type { PartRows } from '../buildPartRows.types';
import { boxFailures } from './partBoxChecks';
import { holds } from './partBoxFill';
import { placedRows, rowLabel } from './partOrder';
import type { RowFailure } from './partTester.types';
import type { PageSight } from './partVisibility.types';

const most = 12;

/**
 * Pure: the boxes the design draws around rows. For each one, the first of its rows the page
 * shows exactly once is the anchor: some built box (a border, a shadow or a background) must
 * hold the anchor and none of the part's rows the design draws outside. Every other row of the
 * design's box must then lie in such a built box too. Rows shown twice or not at all take no part.
 * A box the contract gives a style, and a band, is then judged on what it paints (`boxFailures`).
 */
export function surfaceFailures(wanted: PartRows, sight: PageSight, viewport: string) {
	const placed = placedRows(wanted.rows, sight.rows);
	const failures = new Map<string, RowFailure>();
	const tell = (row: string, expected: string, seen: string) =>
		failures.has(row) || failures.set(row, { row, check: 'surface', viewport, expected, seen });
	for (const surface of sight.surfaces ? (wanted.surfaces ?? []) : []) {
		const inside = placed.filter(({ row }) => surface.rows.includes(row.id));
		const outside = placed.filter(({ row }) => !surface.rows.includes(row.id));
		const [anchor, ...rest] = inside;
		if (!anchor) continue;
		const boxes = sight.surfaces!.filter(
			(box) => holds(box, anchor.edges) && !outside.some((row) => holds(box, row.edges))
		);
		const more = rest.filter(({ row }) => row.id !== anchor.row.id);
		if (!boxes.length)
			tell(
				surface.id,
				`a box drawn around ${rowLabel(anchor.row)}${more.length ? ' and the rows the design boxes with it' : ''}, as the design draws ${surface.id}`,
				'no border, shadow or background holds it without rows from outside that box'
			);
		for (const { row, edges } of boxes.length ? more : [])
			if (!boxes.some((box) => holds(box, edges)))
				tell(
					`${surface.id}:${row.id}`,
					`${rowLabel(row)} inside the same box as ${rowLabel(anchor.row)}, as the design draws ${surface.id}`,
					'drawn outside that box'
				);
	}
	return [...failures.values(), ...boxFailures(wanted, sight, placed, viewport)].slice(0, most);
}
