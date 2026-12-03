import { describe, expect, test } from 'vitest';
import {
	besideFailures,
	rightEndFailures
} from '../../../src/commands/development-tooling/build-command/part-tester/partBeside';
import type { PartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import type {
	Edges,
	PageSight,
	Sighting
} from '../../../src/commands/development-tooling/build-command/part-tester/partVisibility.types';

const at = (id: string, value: string, [x, y, width, height]: number[]) => ({
	...{ id, kind: 'text' as const, value },
	box: { x, y, width, height }
});
const control = (role: string, id: string, value: string, box: number[]) => ({
	...at(id, value, box),
	...{ kind: 'control' as const, role }
});
const shown = (left: number, right: number, top = 0, count = 1): Sighting => ({
	...{ ok: true, seen: 'visible', count },
	edges: [left, top, right, top + 20]
});
const sight = (rows: Sighting[], built: Edges | null = null): PageSight => ({
	...{ rows, built },
	...{ values: [], texts: [] }
});
const judge = (part: PartRows, seen: PageSight, fitted = true) =>
	rightEndFailures(part, seen, desktop, fitted);
const desktop = '1440x900';

describe('side by side against the design', () => {
	// Run 113's Settings list, as its plan has it: the switch at the end of the label's line.
	const label = at('e214', 'Show on Home', [1025, 366, 310, 21]);
	const toggle = control('switch', 'e216', 'Show on Home', [1347, 372, 44, 27]);
	const list = { part: 'Settings list', rows: [label, toggle] };

	test('rows on one design line keep their order from left to right', () => {
		expect(besideFailures(list, sight([shown(16, 137), shown(338, 382)]), desktop)).toEqual([]);
		// Within 2px the two only touch.
		expect(besideFailures(list, sight([shown(16, 137), shown(135, 179)]), desktop)).toEqual([]);
		const under = sight([shown(16, 137), shown(16, 60, 40)]);
		expect(besideFailures(list, under, desktop)).toEqual([
			{
				...{ row: 'e214|e216', check: 'beside', viewport: desktop },
				expected:
					'"Show on Home" left of switch "Show on Home", on one line as the design has them',
				seen: '"Show on Home" spans x 16 to 137 at y 0, switch "Show on Home" spans x 16 to 60 at y 40'
			}
		]);
	});

	test('at most twelve pairs are told', () => {
		const rows = [0, 1, 2, 3, 4, 5].map((index) =>
			at(`e${index}`, `Row ${index}`, [index * 100, 0, 90, 20])
		);
		// Built in the opposite order, fifteen pairs changed places.
		const reversed = sight(rows.map((_, index) => shown(500 - index * 100, 590 - index * 100)));
		expect(besideFailures({ part: 'Row', rows }, reversed, desktop)).toHaveLength(12);
	});

	test('rows on different design lines, or shown twice, are not compared', () => {
		// The value overlaps the detail line by 7 of its 17px: under half, so not one line.
		const detail = at('e220', 'On Reminders and the calendar', [1025, 444, 255, 17]);
		const value = at('e221', 'Sat 5 Dec, 10:00', [1291, 432, 100, 19]);
		const lines = { part: 'Settings row', rows: [detail, value] };
		expect(besideFailures(lines, sight([shown(0, 190), shown(0, 100, 40)]), desktop)).toEqual([]);
		const twice = sight([shown(16, 137, 0, 2), shown(16, 60, 40)]);
		expect(besideFailures(list, twice, desktop)).toEqual([]);
	});
});

describe('the right end against the design', () => {
	const due = at('e219', 'Due', [1025, 422, 255, 21]);
	const value = at('e221', 'Sat 5 Dec, 10:00', [1291, 432, 100, 19]);
	const pair = {
		part: 'Pair',
		box: { x: 1025, y: 422, width: 366, height: 39 },
		rows: [due, value]
	};
	test('a row the design ends at the right edge of a component ends there when built', () => {
		expect(judge(pair, sight([shown(0, 30), shown(261, 366)], [0, 0, 366, 39]))).toEqual([]);
		expect(judge(pair, sight([shown(0, 30), shown(187, 292)], [0, 0, 366, 39]))).toEqual([
			{
				...{ row: 'e221', check: 'beside', viewport: desktop },
				expected: '"Sat 5 Dec, 10:00" at the right end, as the design has it',
				seen: 'it ends at x 292, 74px before the right edge of what was built (x 366)'
			}
		]);
	});

	test('what the design itself leaves, and a design box wider than its row, are allowed', () => {
		// Run 113's Agent chip: the design ends the button 7px before the chip's edge, the build 9px.
		const remove = control('button', 'e233', 'Remove Family', [1113, 594, 21, 21]);
		const chip = { part: 'Chip', box: { x: 1025, y: 586, width: 116, height: 37 }, rows: [remove] };
		expect(judge(chip, sight([shown(78, 99)], [0, 0, 108, 37]))).toEqual([]);
		// A text 10px wide in a design box of 120px may start the box: 110px short is in the box.
		const loose = { ...pair, rows: [at('e9', '5', [1271, 432, 120, 19])] };
		expect(judge(loose, sight([shown(246, 256)], [0, 0, 366, 39]))).toEqual([]);
	});
});

describe('the right end of a part that is not rendered at its design width', () => {
	test('a section is as wide as the browser: not judged; the page is the box around its rows', () => {
		const chips = [
			at('e55', 'Laptop overloaded', [1014, 23, 108, 17]),
			at('e63', '3 reminders due', [1300, 23, 93, 17])
		];
		const alerts = { part: 'Alerts', box: { x: 975, y: 9, width: 433, height: 45 }, rows: chips };
		const wide = sight([shown(67, 198), shown(373, 488)], [0, 0, 1440, 45]);
		expect(judge(alerts, wide, false)).toEqual([]);
		// Run 113's page: the alert chips under the title, where the design ends them at the right.
		const title = at('e49', 'Groceries', [252, 18, 145, 27]);
		const page = {
			part: 'Page',
			rows: [title, ...chips, at('e71', 'Delete list', [1289, 88, 119, 44])]
		};
		const under = sight([
			shown(81, 206),
			shown(67, 198, 54),
			shown(373, 488, 54),
			shown(1313, 1395, 99)
		]);
		expect(judge(page, under, false).map((failure) => failure.row)).toEqual(['e63']);
		const beside = sight([
			shown(81, 206),
			shown(1010, 1141),
			shown(1290, 1395),
			shown(1313, 1395, 99)
		]);
		expect(judge(page, beside, false)).toEqual([]);
	});
});
