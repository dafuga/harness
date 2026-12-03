import { describe, expect, test } from 'vitest';
import {
	commonRegion,
	noCropBlock,
	withCrops
} from '../../../src/commands/development-tooling/build-command/buildPartCrops';
import { ownPicture } from '../../../src/commands/development-tooling/build-command/part-tester/pictureFacts';
import { dab, flat, tones } from './partPictureDraw';

const at = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
const row = (id: string) => ({ id, kind: 'text' as const, value: id, box: at(0, 0, 1, 1) });

/** The tree of a dialog artboard: the app (e1, e2) behind a dialog (e3) with a header and a list. */
const tree = [
	{ id: 'e1', parent: '-', rect: at(0, 0, 1440, 960) },
	{ id: 'e2', parent: 'e1', rect: at(40, 40, 200, 30) },
	{ id: 'e3', parent: '-', rect: at(920, 0, 520, 960) },
	{ id: 'e4', parent: 'e3', rect: at(921, 0, 519, 89) },
	{ id: 'e5', parent: 'e4', rect: at(945, 22, 164, 26) },
	{ id: 't6', parent: 'e5', rect: at(945, 22, 100, 26) },
	{ id: 'e7', parent: 'e3', rect: at(921, 155, 519, 805) }
];

describe('the region of the artboard a page itself draws', () => {
	test('it is the box of the element that holds every row of the page', () => {
		expect(commonRegion([row('t6'), row('e7')], tree)).toEqual(tree[2].rect);
		expect(commonRegion([row('e5'), row('t6')], tree)).toEqual(tree[4].rect);
		// Rows the plan's tree does not hold, such as a slot's, do not decide.
		expect(commonRegion([row('t6'), row('e7'), row('slot:end')], tree)).toEqual(tree[2].rect);
	});

	test('rows that share no element leave the page the whole artboard', () => {
		expect(commonRegion([row('e2'), row('e7')], tree)).toBeUndefined();
		expect(commonRegion([], tree)).toBeUndefined();
	});
});

describe('the design picture the build fixes for each part', () => {
	const parts = [
		{ part: 'Page', rows: [row('t6'), row('e7')] },
		{ part: 'Badge', box: at(984, 111, 23, 21), rows: [row('e5')] },
		{ part: 'Row', box: at(945, 198, 471, 60), rows: [] }
	];
	const plan = [
		{ name: 'Page', image: 'artboard-0.png' },
		{ name: 'Badge', image: 'shared-5.png' },
		{ name: 'Row', image: null }
	];

	test('a held crop is fixed, a part without one is marked, and the page gets its region', () => {
		const held = (image: string) => image === 'artboard-0.png';
		const fixed = withCrops({ parts, page: [] }, plan, held, tree);
		expect(fixed.parts).toEqual([
			{ ...parts[0], region: tree[2].rect, picture: 'artboard-0.png' },
			{ ...parts[1], unpictured: 'the plan folder does not hold shared-5.png' },
			{ ...parts[2], unpictured: 'the plan names no design crop for this part' }
		]);
		expect(noCropBlock(fixed, 'HubScheduledDialog')).toBe(
			'There is no design picture to prove 2 of 3 parts of HubScheduledDialog against (Badge, Row): the plan folder does not hold shared-5.png; the plan names no design crop for this part. These parts can never pass the shared tester, so no part work was started. Re-plan the page (harness plan page HubScheduledDialog) and build again.'
		);
	});

	test('a plan folder without any picture is left unmarked, and blocked all the same', () => {
		const older = withCrops({ parts, page: [] }, plan, () => false);
		expect(older.parts).toEqual(parts);
		expect(noCropBlock(older, 'Lists')).toMatch(
			/^There is no design picture to prove 3 of 3 parts of Lists against \(Page, Badge, Row\): the plan folder holds no design picture\./
		);
		const all = withCrops({ parts, page: [] }, plan.slice(0, 2), () => true);
		expect(noCropBlock({ parts: all.parts.slice(0, 2) }, 'Lists')).toBeUndefined();
	});
});

describe('a part cut out of its picture', () => {
	test('its own pixels are a picture of their own, with nothing around them', () => {
		const picture = dab(flat(6, 4, tones.page), tones.dark, (x, y) => x >= 2 && y >= 1);
		const own = ownPicture({ ...picture, box: at(2, 1, 3, 2) });
		expect(own).toMatchObject({ width: 3, height: 2, box: at(0, 0, 3, 2) });
		expect([...own.data.subarray(0, 4)]).toEqual([...tones.dark, 255]);
		expect(new Set(own.data.filter((_, index) => index % 4 === 0))).toEqual(new Set([117]));
	});
});
