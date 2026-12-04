import { describe, expect, test } from 'vitest';
import { phoneBrief } from '../../../src/commands/development-tooling/build-command/buildPhoneBrief';
import { styleBrief } from '../../../src/commands/development-tooling/build-command/buildStyleBrief';
import { phoneTypeFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partPhoneType';
import { styleMisses } from '../../../src/commands/development-tooling/build-command/part-tester/partStyleChecks';
import { designed, phoneDesigned } from './typeFixture';

/*
 * Where each limit lies, from measurement: 34 built parts that pass today were judged again
 * against their regenerated contracts (reports/typography-rows-report.md of tracker sbk6ze). A
 * check that would fail parts a person sees as the same is stated and named, never failed alone.
 */
const text = { colour: 'rgb(26,35,48)', fontSize: 13, fontWeight: 500, letterSpacing: 0 };
const built = (design: object, change: object) => styleMisses(design, { ...design, ...change });

describe('typography that is stated, and never fails a row alone', () => {
	test('one weight step: 9 of 34 passing parts are one step off, and the eye review calls it too strict', () => {
		expect(built(text, { fontWeight: 400 })).toEqual([]);
		expect(built(designed.eyebrow, { fontWeight: 700 })).toEqual([]);
		expect(built({ ...text, fontWeight: 650 }, { fontWeight: 700 })).toEqual([]);
	});

	test('the line height: a passing row list is 3.8px taller a line, phone badges 5px shorter', () => {
		expect(built({ ...text, lineHeight: 18.2 }, { lineHeight: 22 })).toEqual([]);
		expect(built({ ...text, lineHeight: 18 }, { lineHeight: 13 })).toEqual([]);
		expect(built({ ...text, lineHeight: 18 }, { lineHeight: undefined })).toEqual([]);
	});

	test('a row that fails on something else names them with it', () => {
		const row = { ...text, lineHeight: 18.2 };
		const wrong = { colour: 'rgb(200,0,0)', fontWeight: 400, lineHeight: 22 };
		expect(built(row, wrong)).toEqual([
			['text colour rgb(26,35,48)', 'text colour rgb(200,0,0)'],
			['font-weight 500', 'font-weight 400'],
			['line-height 18.2px (1.4)', 'line-height 22px (1.69)']
		]);
	});
});

describe('typography a row fails on', () => {
	test('bold for regular, as before, and two weight steps', () => {
		expect(built(text, { fontWeight: 600 })).toEqual([['font-weight 500', 'font-weight 600']]);
		expect(built(designed.title, { fontWeight: 900 })).toEqual([
			['font-weight 700', 'font-weight 900']
		]);
	});

	test('letter spacing past 0.03em of the text size and a third of a pixel', () => {
		// The widest difference among the passing parts: 0.32px on 16px text.
		const title = { ...text, fontSize: 16 };
		expect(built(title, { letterSpacing: -0.32 })).toEqual([]);
		expect(built(title, { letterSpacing: -0.5 })).toEqual([
			['letter-spacing normal', 'letter-spacing -0.031em (-0.5px)']
		]);
		expect(built({ ...text, fontSize: 9 }, { letterSpacing: 0.3 })).toEqual([]);
		expect(built(designed.eyebrow, { letterSpacing: 0.24 })).toEqual([
			['letter-spacing 0.08em (0.96px)', 'letter-spacing 0.02em (0.24px)']
		]);
	});
});

describe('the phone size, where a failed row is never excused by the eye review', () => {
	const box = { x: 0, y: 0, width: 100, height: 20 };
	const judged = (design: object, drawn: object) =>
		phoneTypeFailures(
			[{ id: 'p1', kind: 'text', value: 'Add agent', box, look: { style: design } }],
			[{ ok: true, seen: 'visible', count: 1, edges: [0, 0, 100, 20], style: drawn }],
			'390x844'
		).map(({ expected, seen }) => `${expected} | ${seen}`);
	const button = { fontSize: 15, fontWeight: 700, letterSpacing: 0, lineHeight: 20 };

	test('a text size may be 2px off there: two of four passing sections are', () => {
		expect(judged(button, { ...button, fontSize: 13, lineHeight: 17 })).toEqual([]);
		expect(judged(button, { ...button, fontSize: 12 })).toEqual([
			'text size 15px, as the phone design draws "Add agent" | text size 12px'
		]);
	});

	test('bold for regular fails there as at the desktop size; a row shown twice is not judged', () => {
		expect(judged(button, { ...button, fontWeight: 400 })).toEqual([
			'font-weight 700, as the phone design draws "Add agent" | font-weight 400'
		]);
		const twice = [{ ok: true, seen: 'visible', count: 2, edges: null, style: {} }];
		const row = { id: 'p1', kind: 'text' as const, value: 'Add agent', box };
		expect(phoneTypeFailures([{ ...row, look: { style: button } }], twice, '390x844')).toEqual([]);
	});

	test('each cloned fragment keeps the phone design’s corners and padding within 2px', () => {
		const mark = phoneDesigned.mark;
		const padded = (padding: number[]) => ({
			...mark,
			fragments: { ...mark.fragments, padding }
		});
		expect(judged(mark, padded([0, 6, 0, 6]))).toEqual([]);
		expect(judged(mark, padded([0, 8, 0, 8]))[0]).toContain(
			'padding 0px 4px 0px 4px on every fragment, as the phone design draws "Add agent" | each of its 2 line fragments drawn whole'
		);
	});
});

describe('what the worker is told the tester fails', () => {
	const box = { x: 0, y: 0, width: 100, height: 20 };
	const row = (style: object) => ({
		...{ id: 'e2', kind: 'text' as const, value: 'Add agent', box },
		look: { style }
	});
	const fails =
		'bold for regular or a font weight two steps off (one step, such as 700 for 600, and the line height are named in a failed row but never fail alone), letter spacing more than 0.03em of the text size and a third of a pixel off';

	test('an exact contract says what of its typography fails, an older one bold against regular', () => {
		const [exact] = styleBrief({ part: 'Bar', rows: [row({ ...text, lineHeight: 18 })] });
		expect(exact).toContain(`text size within 1px, ${fails}`);
		expect(exact).toContain('Write every font-weight, letter-spacing and line-height exactly');
		const [older] = styleBrief({ part: 'Bar', rows: [row({ colour: text.colour, fontSize: 13 })] });
		expect(older).toContain('text size within 1px, bold (600 or more) against regular, a painted');
		expect(older).not.toContain('letter-spacing');
		const phone = { width: 390, height: 844, absent: [], rows: [row(phoneDesigned.eyebrow)] };
		const [small] = phoneBrief('section', { part: 'Bar', rows: [], phone });
		expect(small).toContain(`The tester fails a text size more than 2px off, ${fails}`);
		const bare = { ...phone, rows: [{ ...row({}), look: undefined }] };
		expect(phoneBrief('section', { part: 'Bar', rows: [], phone: bare })[0]).not.toContain(
			'font-weight'
		);
	});
});
