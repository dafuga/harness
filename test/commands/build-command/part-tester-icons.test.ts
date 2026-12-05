import { describe, expect, test } from 'vitest';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { lookBrief } from '../../../src/commands/development-tooling/build-command/buildLookBrief';
import { withLooks } from '../../../src/commands/development-tooling/build-command/buildPartLooks';
import { phoneFacts } from '../../../src/commands/development-tooling/build-command/designPhone';
import { lookFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partLookChecks';
import { phoneFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partPhone';
import { icons } from './partIconFixture';

/** Points along a line and around a circle, as an icon's outline is read: x, y in hundredths. */
const line = ([x, y]: number[], [toX, toY]: number[], steps = 8) =>
	Array.from({ length: steps + 1 }, (_, at) => [
		Math.round(x + ((toX - x) * at) / steps),
		Math.round(y + ((toY - y) * at) / steps)
	]).flat();
const ring = (steps = 32) =>
	Array.from({ length: steps }, (_, at) => [
		Math.round(50 + 50 * Math.cos((at / steps) * 2 * Math.PI)),
		Math.round(50 + 50 * Math.sin((at / steps) * 2 * Math.PI))
	]).flat();
/** The tick of the Reminders design, the same tick as another set draws it, and its clock. */
const tick = [...line([0, 56], [33, 89]), ...line([33, 89], [100, 11], 16)];
const otherTick = [...line([0, 53], [31, 84]), ...line([31, 84], [100, 16], 16)];
const clock = [...ring(), ...line([50, 25], [50, 50], 4), ...line([50, 50], [67, 62], 4)];

const box = { x: 0, y: 0, width: 16, height: 16 };
const edges = [0, 0, 16, 16];
const sight = (found: object) => ({ rows: [], values: [], built: null, texts: [], ...found });
const told = (failures: { row: string; check: string; expected: string; seen: string }[]) =>
	failures.map(({ row, check, expected, seen }) => [row, check, expected, seen]);
const drawn = (mark: string) => `drawn as the design has it: ${mark}`;

describe('the icons a crop draws', () => {
	const done = { id: 'e86', box, points: tick, mark: icons.tick };
	const chip = { ...done, id: 'e53', by: 'Laptop overloaded' };
	const part = (found: object[]) => ({ part: 'Icon action', rows: [], icons: found });
	const judged = (wanted: object[], built: object[]) =>
		told(lookFailures(part(wanted) as never, sight({ icons: built }), '1440x900'));

	test('a tick cannot be built as a clock, whatever box the build draws it in', () => {
		expect(judged([done], [{ edges, points: otherTick }])).toEqual([]);
		expect(judged([done], [{ edges, points: clock, mark: icons.clock }])).toEqual([
			['e86', 'look', `the icon (e86) ${drawn(icons.tick)}`, `another icon: ${icons.clock}`]
		]);
	});

	test('an icon the design draws is drawn: one built icon stands for one design icon', () => {
		const seen = 'no icon: the part draws 1 icon where the design draws 2';
		expect(judged([chip, done], [{ edges, points: tick }])).toEqual([
			['e86', 'look', `the icon (e86) ${drawn(icons.tick)}`, seen]
		]);
		expect(judged([chip], [])).toEqual([
			[
				...['e53', 'look', `the icon beside "Laptop overloaded" (e53) ${drawn(icons.tick)}`],
				'no icon: the part draws 0 icons where the design draws 1'
			]
		]);
	});

	test('an icon whose outline could not be read, and a part not read for icons, are left alone', () => {
		expect(judged([done], [{ edges }])).toEqual([]);
		expect(told(lookFailures(part([done]) as never, sight({}) as never, '1440x900'))).toEqual([]);
	});
});

describe('the design token behind a row', () => {
	const due = { id: 'e82', kind: 'text', value: 'Due now', box };
	const wanted = (paint: string[]) => ({ part: 'Tag', rows: [{ ...due, look: { paint } }] });
	const seen = (paint: object) => ({ ok: true, seen: 'visible', count: 1, edges, look: { paint } });
	const judged = (paint: string[], found: object) =>
		told(lookFailures(wanted(paint) as never, sight({ rows: [seen(found)] }), '1440x900'));
	const tint = '--hx-color-primary-tint';

	test('a chip is painted with the token the design paints it with, whatever the theme makes of it', () => {
		expect(judged([tint], { painted: [tint], unknown: [] })).toEqual([]);
		const warm = { painted: [], unknown: [], ground: 'rgba(243, 173, 65, 0.14)' };
		expect(judged([tint, '--tint'], warm)).toEqual([
			[
				...['e82', 'look', `"Due now" on a background of ${tint}, as the design has it`],
				'its background is rgba(243, 173, 65, 0.14)'
			]
		]);
		expect(judged([tint], { painted: [], unknown: [] })).toMatchObject([
			['e82', 'look', expect.any(String), 'no background painted on it']
		]);
	});

	test('a token the project does not define is not judged', () => {
		expect(judged([tint], { painted: [], unknown: [tint], ground: 'rgb(1, 2, 3)' })).toEqual([]);
	});
});

describe('icons and repeats at the phone size', () => {
	const row = { id: 'p1', kind: 'text', value: '3', box, times: 2 };
	const bars = { id: 'pi4', box, points: clock, mark: icons.bars, by: 'Tasks' };
	const facts = { width: 390, height: 844, rows: [row], absent: [], icons: [bars] };
	const wanted = { part: 'Page', rows: [], phone: facts };
	const shown = (count: number, built: object[]) =>
		sight({ rows: [{ ok: true, seen: 'visible', count, edges }], icons: built });
	const judged = (count: number, built: object[]) =>
		told(
			phoneFailures(wanted as never, sight({}), shown(count, built), {
				width: 390,
				height: 844
			})
		);

	test('a badge the phone design shows twice is shown twice, and a tab icon is drawn', () => {
		expect(judged(2, [{ edges, points: clock }])).toEqual([]);
		expect(judged(1, [])).toEqual([
			[
				'p1',
				'phone',
				'"3" shown 2 times at the phone size, as the phone design has it',
				'shown once'
			],
			[
				...['pi4', 'phone', `the icon beside "Tasks" (pi4) ${drawn(icons.bars)}`],
				'no icon: the part draws 0 icons where the design draws 1'
			]
		]);
	});

	test('the phone facts count a repeated text and keep each icon with the text beside it', () => {
		const at = (x: number): [number, number, number, number] => [x, 0, x + 10, 10];
		const texts = [
			{ text: '3', edges: at(0) },
			{ text: 'Tasks', edges: at(40) },
			{ text: '3', edges: at(80) }
		];
		const seen = [{ edges: at(20), points: clock, mark: icons.bars, by: 'Tasks' }];
		const phone = { width: 390, height: 844, sight: { texts, controls: [], icons: seen } };
		const found = phoneFacts({ part: 'Page', rows: [] }, phone);
		expect(found.rows.map(({ id, value, times }) => [id, value, times])).toEqual([
			['p1', '3', 2],
			['p2', 'Tasks', undefined]
		]);
		expect(found).toMatchObject({ icons: [{ id: 'pi1', points: clock, by: 'Tasks' }] });
	});
});

describe('the icon and token facts of the contract stage', () => {
	const element = ([id, parent, tag]: string[], rect: number[], text = '') => ({
		...{ id, parent, tag, role: '', label: '', text },
		rect: { x: rect[0], y: rect[1], width: rect[2], height: rect[3] }
	});
	const elements = [
		element(['e1', '', 'section'], [0, 0, 400, 100]),
		element(['e2', 'e1', 'span'], [10, 10, 160, 30]),
		element(['e3', 'e2', 'svg'], [22, 17, 16, 16]),
		element(['e6', 'e2', 'span'], [44, 16, 114, 18], 'Laptop overloaded'),
		element(['e13', 'e1', 'svg'], [300, 50, 16, 16])
	];
	const plain = { struck: false, border: 'none', surface: false };
	const looks = new Map<string, object>([
		['e2', { ...plain, paint: ['--hx-color-primary-tint'] }],
		['e3', { ...plain, icon: { points: clock, mark: icons.monitor } }],
		['e6', plain],
		['e13', { ...plain, icon: { points: tick, mark: icons.tick } }]
	]);
	const chip = { id: 'e6', kind: 'text', value: 'Laptop overloaded', box: elements[3].rect };
	const input = {
		...{ main: [{ name: 'Card', description: '', usedBy: [], image: null }], shared: [], data: [] },
		...{ visual: [{ name: 'Card', elementIds: ['e1'] }], elements }
	};
	const fixed = () =>
		withLooks(
			{ parts: [{ part: 'Card', rows: [chip] }], page: [] } as unknown as BuildRows,
			input,
			looks as never
		);

	test('a part gets the icons of its crop, and a row the token of the chip closely around it', () => {
		const [card] = fixed().parts;
		expect(card.rows[0].look).toMatchObject({ paint: ['--hx-color-primary-tint'] });
		expect(card).toMatchObject({
			icons: [
				{ id: 'e3', points: clock, mark: icons.monitor, by: 'Laptop overloaded' },
				{ id: 'e13', points: tick, mark: icons.tick }
			]
		});
		expect((card as { icons: { by?: string }[] }).icons[1].by).toBeUndefined();
	});

	test('the brief gives each icon to draw and each token to paint with', () => {
		const [brief] = lookBrief(fixed().parts[0]);
		expect(brief).toContain(`- icon beside "Laptop overloaded" (e3): ${icons.monitor}`);
		expect(brief).toContain(`- icon (e13): ${icons.tick}`);
		expect(brief).toContain(
			'- text "Laptop overloaded" (e6): background var(--hx-color-primary-tint)'
		);
	});
});
