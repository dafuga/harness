import { describe, expect, test } from 'vitest';
import type { PartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { lookFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partLookChecks';
import { surfaceFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partSurface';
import type {
	Edges,
	PageSight
} from '../../../src/commands/development-tooling/build-command/part-tester/partVisibility.types';

const view = '1440x960';
const white = 'rgb(250,252,254)';
const yellow = 'rgb(252,242,212)';
const grey = 'rgb(207,214,224)';
const faint = 'rgb(201,196,172)';
const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const text = (id: string, value: string, y: number) => ({
	...{ id, kind: 'text' as const, value },
	box: box(20, y, 100, 18)
});
const rows = [text('e2', 'Other', 10), text('e3', 'Write your own', 30), text('e5', 'Case', 80)];
const edge = { width: 1, line: 'dashed', colour: grey };
const answer = { width: 200, height: 60, background: white, border: edge, radius: 8 };
const mark = { id: 'e6', value: '|', box: box(130, 80, 5, 18) };
const marks = [{ ...mark, style: { colour: faint, fontSize: 13, fontWeight: 400 } }];

/** A contract as the build writes it now: the box around two rows with its style, and a mark. */
const exact = {
	...{ part: 'Card', rows, marks },
	surfaces: [{ id: 'e1', box: box(10, 0, 200, 60), rows: ['e2', 'e3'], style: answer }]
} as unknown as PartRows;
/** The same contract as a build wrote it before: the box and its rows, no style and no mark. */
const older = {
	...{ part: 'Card', rows },
	surfaces: [{ id: 'e1', box: box(10, 0, 200, 60), rows: ['e2', 'e3'] }]
} as unknown as PartRows;

const around: Edges = [10, 0, 210, 60];
const seen = (edges: Edges) => ({ ok: true, seen: '', count: 1, edges });
/** A built part: the two rows in one dashed box that fills nothing, and "/" in the text colour. */
const sight = (more: object = {}): PageSight => ({
	rows: [seen([20, 10, 120, 28]), seen([20, 30, 120, 48]), seen([20, 80, 120, 98])],
	...{ values: [], built: [0, 0, 300, 120], texts: [], surfaces: [around], fills: [] },
	boxes: [
		{ edges: around, style: { width: 200, height: 60, border: edge, radius: 8 }, ground: yellow }
	],
	marks: [{ text: '/', style: { colour: 'rgb(26,35,48)', fontSize: 13, fontWeight: 400 } }],
	...more
});

describe('a contract written before boxes had a style and marks were read', () => {
	test('is judged as before: some box around the rows, whatever it paints', () => {
		expect(surfaceFailures(older, sight(), view)).toEqual([]);
		expect(lookFailures(older, sight(), view)).toEqual([]);
		expect(surfaceFailures(older, sight({ surfaces: [] }), view)).toMatchObject([
			{ row: 'e1', check: 'surface' }
		]);
	});
});

describe('a contract that holds the style of a box and its marks', () => {
	test('fails a box that paints another fill, and a missing character, in words', () => {
		const [filled, ...rest] = surfaceFailures(exact, sight(), view);
		expect(rest).toEqual([]);
		expect(filled).toEqual({
			...{ row: 'e1', check: 'style', viewport: view },
			expected: `background ${white}, as the design draws the box (e1) around "Other" and "Write your own"`,
			seen: `no background of its own (${yellow} shows through)`
		});
		expect(lookFailures(exact, sight(), view)).toEqual([
			{
				...{ row: 'e6', check: 'look', viewport: view },
				expected: `the character "|" drawn as text 1 time, as the design draws e6`,
				seen: '"|" drawn 0 times; the part draws "/" 1 time'
			}
		]);
	});

	test('passes the same box and character, and a sight that read neither judges neither', () => {
		const right = sight({
			boxes: [{ edges: around, style: answer }],
			marks: [{ text: '|', style: { colour: faint, fontSize: 13, fontWeight: 400 } }]
		});
		expect(surfaceFailures(exact, right, view)).toEqual([]);
		expect(lookFailures(exact, right, view)).toEqual([]);
		const unread = sight({ boxes: undefined, marks: undefined });
		expect(surfaceFailures(exact, unread, view)).toEqual([]);
		expect(lookFailures(exact, unread, view)).toEqual([]);
	});

	test('a reused component judged on its own rows is not asked for marks', () => {
		const own = { ...exact, own: true as const, rows: [], surfaces: undefined };
		expect(lookFailures(own, { ...sight(), rows: [] }, view)).toEqual([]);
	});
});
