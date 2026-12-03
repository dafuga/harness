// @harness-uid u_kw7hf3onif
import type { ContractRow } from '../buildPartRows.types';
import type { PlacedRow, RowFailure } from './partTester.types';
import type { Sighting } from './partVisibility.types';

/** How a position failure names a row: the text, or the control's role and name. */
export const rowLabel = (row: ContractRow) =>
	row.kind === 'text' ? `"${row.value}"` : `${row.role} "${row.value}"`;

/** The rows the page shows exactly once, with edges: a repeated row could stand in for another. */
export const placedRows = (rows: ContractRow[], sights: Sighting[]): PlacedRow[] =>
	rows.flatMap((row, index) => {
		const { ok, count, edges } = sights[index];
		return ok && count === 1 && edges ? [{ row, edges }] : [];
	});

/**
 * Pure: top-to-bottom order against the design. Two rows whose design boxes share a column and
 * do not overlap in height must come in the same order in the built part. Only rows the page
 * shows exactly once take part, so a repeated text never stands in for another row.
 */
export function orderFailures(rows: ContractRow[], sights: Sighting[], viewport: string) {
	const placed = placedRows(rows, sights);
	const middle = ({ edges }: PlacedRow) => (edges[1] + edges[3]) / 2;
	const failures: RowFailure[] = [];
	const told = new Set<string>();
	for (const upper of placed)
		for (const lower of placed) {
			const a = upper.row.box;
			const b = lower.row.box;
			const column = a.x < b.x + b.width && b.x < a.x + a.width;
			if (!column || a.y + a.height > b.y) continue;
			if (middle(upper) < middle(lower)) continue;
			// An element can be both a text row and a control row: one pair of elements, one line.
			if (told.has(upper.row.id + lower.row.id)) continue;
			told.add(upper.row.id + lower.row.id);
			failures.push({
				row: `${upper.row.id}>${lower.row.id}`,
				check: 'order',
				viewport,
				expected: `${rowLabel(upper.row)} above ${rowLabel(lower.row)}, as the design has them`,
				seen: `${rowLabel(upper.row)} at y ${Math.round(middle(upper))}, ${rowLabel(lower.row)} at y ${Math.round(middle(lower))}`
			});
		}
	return failures.slice(0, 12);
}
