import { describe, expect, test } from 'vitest';
import { lookFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partLookChecks';
import { marks, seen } from './iconPaintFixture';

const side = (px: number) => ({ width: px, height: px });
const folder = [0, 0, 100, 0, 100, 100, 0, 100];
const tile = { width: 34, height: 34, background: seen.beige, radius: 8 };
/** The folder of the account menu's Projects row as its contract names it: gold, 18px, on its tile. */
const wanted = {
	...{ id: 'e13', box: { x: 20, y: 121, ...side(18) }, points: folder, mark: marks.folder },
	...{ colour: seen.gold, size: side(18), tile: { id: 'e12', ...tile } }
};

describe('a built icon against the colour, size and tile of its design', () => {
	const menu = { part: 'Menu link row', rows: [], icons: [wanted] };
	const built = (more: object = {}) => ({
		...{ edges: [0, 0, 18, 18], points: folder, colour: seen.gold, size: side(18), tile },
		...more
	});
	const judged = (icons: object[], against: object = menu) =>
		lookFailures(
			against as never,
			{ rows: [], values: [], built: null, texts: [], icons } as never,
			'1440x900'
		).map(({ row, check, expected, seen: said }) => [row, check, expected, said]);
	const fail = (expected: string, said: string) => [
		['e13', 'look', `the icon (e13) ${expected}, as the design has it`, said]
	];

	test('the same colour, size and tile pass, and so does what a person cannot tell apart', () => {
		expect(judged([built()])).toEqual([]);
		// Parts that pass today: an icon 2 to 4px off its size, and two dark inks of one theme.
		for (const px of [16, 21]) expect(judged([built({ size: side(px) })])).toEqual([]);
		const slate = { ...menu, icons: [{ ...wanted, colour: 'rgb(51,65,79)' }] };
		for (const colour of ['rgb(59,70,80)', 'rgb(13,26,38)'])
			expect(judged([built({ colour })], slate)).toEqual([]);
	});

	test('an icon in the colour of the text beside it cannot pass', () => {
		expect(judged([built({ colour: seen.ink })])).toEqual(
			fail(`drawn in ${seen.gold}`, `drawn in ${seen.ink}`)
		);
	});

	test('a smaller icon cannot pass', () => {
		expect(judged([built({ size: side(14) })])).toEqual(fail('at 18x18px', 'at 14x14px'));
	});

	test('an icon without its tile, or on a tile of another colour, cannot pass', () => {
		expect(judged([built({ tile: undefined })])).toEqual(
			fail(
				`on a tile of 34x34px, background ${seen.beige}, radius 8px`,
				'on no tile: no box is painted around it alone'
			)
		);
		expect(judged([built({ tile: { ...tile, background: 'rgb(255,255,255)' } })])).toEqual(
			fail(`on a tile of background ${seen.beige}`, 'on a tile of background rgb(255,255,255)')
		);
	});

	test('the menu row as it was built is told all three at once', () => {
		expect(judged([built({ colour: seen.ink, size: side(14), tile: undefined })])).toEqual(
			fail(
				`drawn in ${seen.gold}, at 18x18px, on a tile of 34x34px, background ${seen.beige}, radius 8px`,
				`drawn in ${seen.ink}, at 14x14px, on no tile: no box is painted around it alone`
			)
		);
	});

	test('a contract written before icons had these facts fails no part on them', () => {
		const older = { ...menu, icons: [{ id: 'e13', points: folder, mark: marks.folder }] };
		const bare = built({ colour: seen.ink, size: side(14), tile: undefined });
		expect(judged([bare], older)).toEqual([]);
		// And a built icon the tester read no paint for is not held against a tile.
		expect(judged([{ edges: [0, 0, 18, 18], points: folder }])).toEqual([]);
	});
});
