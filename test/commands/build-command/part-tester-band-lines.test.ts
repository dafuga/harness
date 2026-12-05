import { describe, expect, test } from 'vitest';
import type { PartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import type { SeenBox } from '../../../src/commands/development-tooling/build-command/part-tester/partLook.types';
import { surfaceFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partSurface';
import type {
	Edges,
	PageSight
} from '../../../src/commands/development-tooling/build-command/part-tester/partVisibility.types';

/*
 * A list of three rows ruled between each other, as HubTaskDetailPage's Row list draws it: the
 * design puts the line at the bottom of the first two rows, the passing build at the top of the
 * last two. A person sees the same two lines.
 */
const view = '1440x960';
const white = 'rgb(250,252,254)';
const grey = 'rgb(207,214,224)';
const line = { width: 1, line: 'solid', colour: grey };
const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const text = (id: string, x: number, y: number) => ({
	...{ id, kind: 'text' as const, value: `Row text ${id}` },
	box: box(x, y, 100, 18)
});
const rows = [10, 50, 90].flatMap((y, at) => [
	text(`e${at * 3 + 2}`, 10, y),
	text(`e${at * 3 + 3}`, 200, y)
]);
const band = (id: string, y: number, rowIds: string[]) => ({
	...{ id, box: box(0, y, 400, 40), rows: rowIds, ground: white },
	style: { width: 400, height: 40, border: { bottom: line }, padding: [10, 10, 10, 10] }
});
const contract = {
	...{ part: 'Row list', rows },
	bands: [band('e1', 0, ['e2', 'e3']), band('e4', 40, ['e5', 'e6'])]
} as unknown as PartRows;

const seen = (edges: Edges) => ({ ok: true, seen: '', count: 1, edges });
const list: SeenBox = {
	edges: [0, 0, 400, 120],
	style: { width: 400, height: 120, background: white }
};
const row = (top: number, border: object): SeenBox => ({
	...{ edges: [0, top, 400, top + 40] as Edges, ground: white },
	style: { width: 400, height: 40, border }
});
const sight = (boxes: SeenBox[]): PageSight => ({
	rows: [10, 50, 90].flatMap((y) => [seen([10, y, 110, y + 18]), seen([200, y, 300, y + 18])]),
	...{ values: [], built: [0, 0, 400, 120], texts: [], surfaces: [], fills: [] },
	boxes
});

describe('a band ruled on one side, drawn by its neighbour in the build', () => {
	test('passes when the line a person sees lies between the same rows', () => {
		const built = sight([list, row(40, { top: line }), row(80, { top: line })]);
		expect(surfaceFailures(contract, built, view)).toEqual([]);
	});

	test('fails each band whose line no box draws there, and a line of another colour', () => {
		const bare = surfaceFailures(contract, sight([list]), view);
		expect(bare.map((failure) => failure.row)).toEqual(['e1', 'e4']);
		expect(bare[0]).toMatchObject({
			check: 'style',
			seen: 'nothing painted behind these rows alone'
		});
		expect(bare[0].expected).toContain(`border-bottom 1px solid ${grey}`);
		const red = { ...line, colour: 'rgb(200,40,40)' };
		const wrong = surfaceFailures(
			contract,
			sight([list, row(40, { top: red }), row(80, { top: line })]),
			view
		);
		expect(wrong.map((failure) => failure.row)).toEqual(['e1']);
		expect(wrong[0].seen).toContain('rgb(200,40,40)');
	});
});
