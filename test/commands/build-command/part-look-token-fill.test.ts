import { describe, expect, test } from 'vitest';
import { lookFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partLookChecks';

const tint = '--hx-color-primary-tint';
const box = { x: 801, y: 545, width: 134, height: 34 };
/**
 * Batch 9, item dbqq2p, row e209 as fixed for run-SVGmqz: the board fills the Confirm button
 * with rgb(246,231,180), a strong yellow, and names its token. The app theme gives that token
 * the value #f3c33b57: a wash at a third of full strength, which is never a strong fill.
 */
const row = {
	...{ id: 'e209', kind: 'control', role: 'button', value: 'Confirm answer', box },
	look: { border: 'solid', fill: { hue: 46 }, paint: [tint] }
};
const wanted = { part: 'Answer actions', rows: [row] };
const judged = (look: object, against: object = wanted) =>
	lookFailures(
		against as never,
		{
			...{ values: [], built: null, texts: [] },
			rows: [{ ok: true, seen: 'found', edges: null, count: 1, look }]
		},
		'1440x960'
	).map(({ row: id, expected, seen }) => `${id}: ${expected}; ${seen}`);
const filled = 'button "Confirm answer" filled yellow (hue 46), as the design has it';

describe('a control the design fills with a colour and names the token of', () => {
	test('painted with that token it passes, whatever the theme makes of the token', () => {
		const paint = { painted: [tint], unknown: [], ground: 'rgba(243, 195, 59, 0.34)' };
		expect(judged({ border: 'solid', hues: [], paint })).toEqual([]);
	});

	test('painted with something else it fails on the fill and on the token', () => {
		const paint = { painted: [], unknown: [], ground: 'rgb(250, 252, 254)' };
		expect(judged({ border: 'solid', hues: [], paint })).toEqual([
			`e209: ${filled}; no strong colour on it`,
			`e209: button "Confirm answer" on a background of ${tint}, as the design has it; its background is rgb(250, 252, 254)`
		]);
	});

	test('a token the project does not define cannot stand for the fill: the hue is judged', () => {
		const paint = { painted: [], unknown: [tint] };
		expect(judged({ border: 'solid', hues: [], paint })).toEqual([
			`e209: ${filled}; no strong colour on it`
		]);
		expect(judged({ border: 'solid', hues: [44], paint })).toEqual([]);
	});

	test('a fixed row without a token is judged on the hue, as before', () => {
		const plain = { ...row, look: { border: 'solid', fill: { hue: 46 } } };
		expect(judged({ border: 'solid', hues: [] }, { ...wanted, rows: [plain] })).toEqual([
			`e209: ${filled}; no strong colour on it`
		]);
	});
});
