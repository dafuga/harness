import { describe, expect, test } from 'vitest';
import { styleBrief } from '../../../src/commands/development-tooling/build-command/buildStyleBrief';
import {
	sameColour,
	styleMisses
} from '../../../src/commands/development-tooling/build-command/part-tester/partStyleChecks';
import { styleWords } from '../../../src/commands/development-tooling/build-command/part-tester/partStyleWords';

const line = { width: 1, line: 'solid', colour: 'rgb(253,230,138)' };
/** The Schedule button as build #1's design draws it. */
const button = {
	...{ width: 103, height: 34, background: 'rgb(254,243,199)', border: line, radius: 8 },
	...{ padding: [0, 12, 0, 12], colour: 'rgb(146,64,14)', fontSize: 13, fontWeight: 600 }
};
const misses = (built: object) => styleMisses(button, { ...button, ...built });

describe('how close a built style must be to the design', () => {
	test('colours agree within 6 of 255 on every channel', () => {
		expect(sameColour('rgb(254,243,199)', 'rgb(248,249,205)')).toBe(true);
		expect(sameColour('rgb(254,243,199)', 'rgb(254,243,192)')).toBe(false);
		expect(misses({ background: 'rgb(250,240,196)', colour: 'rgb(150,60,10)' })).toEqual([]);
		expect(misses({ background: 'rgb(107,70,11)' })).toEqual([
			['background rgb(254,243,199)', 'background rgb(107,70,11)']
		]);
		expect(misses({ colour: 'rgb(255,255,255)' })).toEqual([
			['text colour rgb(146,64,14)', 'text colour rgb(255,255,255)']
		]);
	});

	test('a border is there or not on each side, its width within 1px', () => {
		expect(misses({ border: { ...line, width: 2 } })).toEqual([]);
		expect(misses({ border: { ...line, width: 3 } })).toEqual([
			['border 1px solid rgb(253,230,138)', 'border 3px solid rgb(253,230,138)']
		]);
		expect(misses({ border: { bottom: line } })).toEqual([
			['border 1px solid rgb(253,230,138)', 'border-bottom 1px solid rgb(253,230,138)']
		]);
		expect(styleMisses({ ...button, border: undefined }, button)).toEqual([
			['no border', 'border 1px solid rgb(253,230,138)']
		]);
	});

	test('corners are square, a pill, or rounded within 2px; padding within 2px', () => {
		expect(misses({ radius: 10, padding: [2, 10, 2, 10] })).toEqual([]);
		expect(misses({ radius: 4 })).toEqual([['radius 8px', 'radius 4px']]);
		expect(misses({ radius: 'pill' })).toEqual([['radius 8px', 'radius pill']]);
		expect(misses({ radius: undefined })).toEqual([['radius 8px', 'square corners']]);
		expect(misses({ padding: [0, 16, 0, 16] })).toEqual([
			['padding 0px 12px 0px 12px', 'padding 0px 16px 0px 16px']
		]);
	});

	test('text is within 1px, bold from 600; a painted box within 2px or 4 percent', () => {
		expect(misses({ fontSize: 14, fontWeight: 700, width: 107, height: 32 })).toEqual([]);
		expect(misses({ fontSize: 15 })).toEqual([['text size 13px', 'text size 15px']]);
		expect(misses({ fontWeight: 500 })).toEqual([['bold text (600)', 'regular text (500)']]);
		expect(misses({ width: 120 })).toEqual([['103x34px', '120x34px']]);
	});

	test('a part that paints no box is told its fill and border are missing, and no more', () => {
		const bare = { colour: button.colour, fontSize: 13, fontWeight: 600 };
		expect(styleMisses(button, bare)).toEqual([
			['background rgb(254,243,199)', 'no background'],
			['border 1px solid rgb(253,230,138)', 'no border']
		]);
		// A box the design does not paint may be white in the build, never filled or bordered.
		expect(styleMisses(bare, { ...bare, background: 'rgb(255,255,255)' })).toEqual([]);
		expect(styleMisses(bare, { ...bare, background: 'rgb(107,70,11)' })).toEqual([
			['no background fill', 'background rgb(107,70,11)']
		]);
	});
});

describe('what a worker is told of the style the shared tester judges', () => {
	const box = { x: 0, y: 0, width: 103, height: 34 };
	const row = (id: string, style: object, area = box) => ({
		...{ id, kind: 'text' as const, value: `Row ${id}`, box: area },
		look: { style }
	});

	test('the part first, painted boxes before bare text, the smallest first, and a cut list', () => {
		expect(styleWords(button)).toBe(
			'103x34px, background rgb(254,243,199), border 1px solid rgb(253,230,138), radius 8px, padding 0px 12px 0px 12px, text rgb(146,64,14) 13px bold'
		);
		const text = { colour: 'rgb(0,0,0)', fontSize: 14, fontWeight: 400 };
		const small = { ...box, width: 20, height: 20 };
		const rows = [row('e2', text), row('e3', button), row('e4', button, small)];
		const [brief] = styleBrief({ part: 'Card', style: { id: 'e1', ...button }, rows });
		expect(brief.split('\n').map((said) => said.slice(0, 22))).toEqual([
			'Style, read from the a',
			'- this part (e1): 103x',
			'- text "Row e4" (e4): ',
			'- text "Row e3" (e3): ',
			'- text "Row e2" (e2): ',
			'The tester reads the s'
		]);
		expect(brief).toContain('- text "Row e2" (e2): text rgb(0,0,0) 14px regular');
		expect(brief).toContain('whose value equals each colour; never write a literal colour.');
		const many = Array.from({ length: 30 }, (_, at) => row(`e${at + 2}`, text));
		const [long] = styleBrief({ part: 'Page', rows: many });
		expect(long.split('\n')).toHaveLength(13);
		expect(long).toContain('- and 20 more elements, judged the same way');
		expect(long.length).toBeLessThan(1600);
		expect(styleBrief({ part: 'Plain', rows: [] })).toEqual([]);
	});
});
