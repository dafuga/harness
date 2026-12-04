import { describe, expect, test } from 'vitest';
import { phoneBrief } from '../../../src/commands/development-tooling/build-command/buildPhoneBrief';
import { styleBrief } from '../../../src/commands/development-tooling/build-command/buildStyleBrief';
import { phoneFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partPhone';
import { styleMisses } from '../../../src/commands/development-tooling/build-command/part-tester/partStyleChecks';
import { candidate, designed, markBox, phoneDesigned, typeWords } from './typeFixture';

const cloned =
	'each of its 2 line fragments drawn whole (box-decoration-break: clone, and -webkit-box-decoration-break: clone): radius 6px and padding 0px 6px 0px 6px on every fragment';
const sliced =
	'box-decoration-break: slice: the box is cut where the line wraps, so the cut ends have no corners and no padding';

describe('typography the design states exactly', () => {
	test('bold against bold: 600 with wide tracking is not 700 with narrow tracking and looser lines', () => {
		// HubAboutHero, candidate 6fcddcb65a: every style row passed, for both weights are "bold".
		expect(styleMisses(designed.eyebrow, candidate.eyebrow)).toEqual([
			['font-weight 600', 'font-weight 700'],
			['letter-spacing 0.08em (0.96px)', 'letter-spacing 0.02em (0.24px)'],
			['line-height 18px (1.5)', 'line-height 16.8px (1.4)']
		]);
		expect(styleMisses(designed.eyebrow, designed.eyebrow)).toEqual([]);
	});

	test('a contract written before these facts were read is judged as it was', () => {
		const older = { colour: 'rgb(107,74,0)', fontSize: 12, fontWeight: 600 };
		expect(styleMisses(older, candidate.eyebrow)).toEqual([]);
		expect(styleMisses(older, { ...older, fontWeight: 500 })).toEqual([
			['bold text (600)', 'regular text (500)']
		]);
	});
});

describe('an inline box that wraps onto a second line', () => {
	test('a highlight cloned on each line is not the same highlight cut at the line break', () => {
		const built = { ...markBox, fragments: { count: 2, clone: false } };
		expect(styleMisses(markBox, built)).toEqual([[cloned, sliced]]);
		expect(styleMisses(markBox, markBox)).toEqual([]);
		// A contract that never read the fragments holds one box around both lines, as before.
		const older = { ...markBox, fragments: undefined };
		expect(styleMisses(older, built)).toEqual([]);
	});
});

describe('what a worker is told of the typography the shared tester judges', () => {
	const box = { x: 260, y: 116, width: 542, height: 18 };
	const row = (id: string, value: string, style: object) => ({
		...{ id, kind: 'text' as const, value, box },
		look: { style }
	});

	test('the numeric weight, the tracking and the line height of each row, at the desktop size', () => {
		const rows = [
			row('e64', typeWords.eyebrow, designed.eyebrow),
			row('e66', typeWords.mark, markBox)
		];
		const [brief] = styleBrief({ part: 'Hero', rows });
		expect(brief).toContain(
			'- text "FOR PEOPLE WHO BUILD" (e64): text rgb(107,74,0) 12px, font-weight 600, letter-spacing 0.08em (0.96px), line-height 18px (1.5)'
		);
		expect(brief).toContain(
			'- text "Ship what you can prove." (e66): 470x105px, background rgb(251,235,188), radius 6px, padding 0px 6px 0px 6px, wraps onto 2 lines with ' +
				`${cloned}, text rgb(107,74,0) 46px, font-weight 700, letter-spacing -0.02em (-0.92px), line-height 50.6px (1.1)`
		);
	});

	test('the same facts of each row of the phone artboard', () => {
		const at = (y: number) => ({ x: 29, y, width: 324, height: 27 });
		const phone = {
			...{ width: 390, height: 2400, absent: [] },
			rows: [
				{ ...row('p5', typeWords.eyebrow, phoneDesigned.eyebrow), box: at(120) },
				{ ...row('p7', typeWords.mark, phoneDesigned.mark), box: at(155) }
			]
		};
		const [brief] = phoneBrief('section', { part: 'Hero', rows: [], phone });
		expect(brief).toContain(
			'- text "FOR PEOPLE WHO BUILD" (p5) at 29,120, 324x27px: 11px, font-weight 700, letter-spacing 0.08em (0.88px), line-height 14px (1.27)'
		);
		expect(brief).toContain(
			'- text "Ship what you can prove." (p7) at 29,155, 324x27px: 26px, font-weight 800, letter-spacing -0.01em (-0.26px), line-height 29.9px (1.15), wraps onto 2 lines with each of its 2 line fragments drawn whole (box-decoration-break: clone, and -webkit-box-decoration-break: clone): radius 6px and padding 0px 4px 0px 4px on every fragment'
		);
	});
});

describe('the typography of a row at the phone size', () => {
	const at = (y: number) => ({ x: 29, y, width: 324, height: 27 });
	const rows = [
		{
			...{ id: 'p5', kind: 'text' as const, value: typeWords.eyebrow, box: at(120) },
			look: { style: phoneDesigned.eyebrow }
		},
		{
			...{ id: 'p7', kind: 'text' as const, value: typeWords.mark, box: at(155) },
			look: { style: phoneDesigned.mark }
		}
	];
	const wanted = { part: 'Hero', rows: [], phone: { width: 390, height: 2400, absent: [], rows } };
	const view = { width: 390, height: 2400 };
	const seen = (y: number, style: object) => ({
		...{ ok: true, seen: 'visible', count: 1, style },
		edges: [29, y, 353, y + 27] as [number, number, number, number]
	});
	const stacked = { rows: [], values: [], built: null, texts: [] };
	const judged = (eyebrow: object, mark: object) =>
		phoneFailures(
			wanted,
			stacked,
			{ ...stacked, rows: [seen(120, eyebrow), seen(155, mark)] },
			view
		)
			.filter((failure) => failure.check === 'style')
			.map(({ row, viewport, expected, seen }) => [row, viewport, expected, seen]);

	test('the phone design’s own weight, tracking, line height and cloned highlight are judged there', () => {
		expect(judged(phoneDesigned.eyebrow, phoneDesigned.mark)).toEqual([]);
		// The candidate at 390 wide: desktop tracking and line height, a 30px heading, no clone.
		const eyebrow = { fontSize: 11, fontWeight: 700, letterSpacing: 0.22, lineHeight: 15.4 };
		const mark = {
			...{ fontSize: 30, fontWeight: 700, letterSpacing: -0.6, lineHeight: 34.5 },
			fragments: { count: 2, clone: false }
		};
		expect(judged(eyebrow, mark)).toEqual([
			[
				...['p5', '390x2400'],
				'letter-spacing 0.08em (0.88px), line-height 14px (1.27), as the phone design draws "FOR PEOPLE WHO BUILD"',
				'letter-spacing 0.02em (0.22px), line-height 15.4px (1.4)'
			],
			[
				...['p7', '390x2400'],
				'each of its 2 line fragments drawn whole (box-decoration-break: clone, and -webkit-box-decoration-break: clone): radius 6px and padding 0px 4px 0px 4px on every fragment, text size 26px, font-weight 800, letter-spacing -0.01em (-0.26px), line-height 29.9px (1.15), as the phone design draws "Ship what you can prove."',
				`${sliced}, text size 30px, font-weight 700, letter-spacing -0.02em (-0.6px), line-height 34.5px (1.15)`
			]
		]);
	});

	test('a phone row without these facts is only looked for, as before', () => {
		const bare = rows.map(({ look: _, ...row }) => row);
		const older = { ...wanted, phone: { ...wanted.phone, rows: bare } };
		const shown = { ...stacked, rows: [seen(120, {}), seen(155, {})] };
		expect(phoneFailures(older, stacked, shown, view)).toEqual([]);
	});
});
