// @harness-uid u_kw7hf3onif
import type { ContractRow } from '../buildPartRows.types';
import type { NarrowSize } from '../designSizes';
import { rowLabel } from './partOrder';
import type { RowFailure } from './partTester.types';
import { fragmentMiss, namedMisses, sizeLimit, typeDiffs } from './partTypeChecks';
import type { Sighting } from './partVisibility.types';

const most = 12;

/**
 * Pure: the typography of the phone artboard's rows, each on its own row. A text the page shows
 * exactly once at the phone size is held to what the contract stage read from the phone
 * artboard for it: its size within 2px, its weight and letter spacing as at the desktop size,
 * and how its box is broken when it wraps there. A phone row is never excused by the eye
 * review, so nothing fails here that a person would not see. A phone row written before these
 * facts were read has none, and is only looked for, as before.
 */
export function phoneTypeFailures(
	rows: ContractRow[],
	sights: Sighting[],
	viewport: string,
	which: NarrowSize = 'phone'
): RowFailure[] {
	const failures = rows.flatMap((row, index): RowFailure[] => {
		const design = row.look?.style;
		const { ok, count, style: built } = sights[index];
		if (!design || !built || !ok || count !== 1) return [];
		const type = typeDiffs(design, built, sizeLimit.phone);
		const misses = namedMisses([fragmentMiss(design, built, true)], type);
		if (!misses.length) return [];
		const expected = `${misses.map(([wanted]) => wanted).join(', ')}, as the ${which} design draws ${rowLabel(row)}`;
		const seen = misses.map(([, drawn]) => drawn).join(', ');
		return [{ row: row.id, check: 'style', viewport, expected, seen }];
	});
	return failures.slice(0, most);
}
