// @harness-uid u_kw7hf3onif
import type { ContractRow } from '../buildPartRows.types';
import type { RowFailure } from './partTester.types';
import type { Sighting } from './partVisibility.types';

const label = (row: ContractRow) =>
	row.kind === 'text' ? `"${row.value}"` : `${row.role} "${row.value}"`;

/**
 * Pure: top-to-bottom order against the design. Two rows whose design boxes share a column and
 * do not overlap in height must come in the same order in the built part. Only rows the page
 * shows exactly once take part, so a repeated text never stands in for another row.
 */
export function orderFailures(rows: ContractRow[], sights: Sighting[], viewport: string) {
	const placed = rows
		.map((row, index) => ({ row, sight: sights[index] }))
		.filter(({ sight }) => sight.ok && sight.count === 1 && sight.edges);
	const middle = (sight: Sighting) => (sight.edges![1] + sight.edges![3]) / 2;
	const failures: RowFailure[] = [];
	const told = new Set<string>();
	for (const upper of placed)
		for (const lower of placed) {
			const a = upper.row.box;
			const b = lower.row.box;
			const column = a.x < b.x + b.width && b.x < a.x + a.width;
			if (!column || a.y + a.height > b.y) continue;
			if (middle(upper.sight) < middle(lower.sight)) continue;
			// An element can be both a text row and a control row: one pair of elements, one line.
			if (told.has(upper.row.id + lower.row.id)) continue;
			told.add(upper.row.id + lower.row.id);
			failures.push({
				row: `${upper.row.id}>${lower.row.id}`,
				check: 'order',
				viewport,
				expected: `${label(upper.row)} above ${label(lower.row)}, as the design has them`,
				seen: `${label(upper.row)} at y ${Math.round(middle(upper.sight))}, ${label(lower.row)} at y ${Math.round(middle(lower.sight))}`
			});
		}
	return failures.slice(0, 12);
}
