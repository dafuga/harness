import { describe, expect, test } from 'vitest';
import { judgePart } from '../../../src/commands/development-tooling/build-command/part-tester/judgePart';
import type { PartTools } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';

const box = { x: 0, y: 0, width: 10, height: 10 };
const text = (id: string, value: string, look?: object) => ({
	...{ id, kind: 'text', value, box },
	...(look ? { look } : {})
});
const control = (role: string, id: string, value: string, look: object) => ({
	...text(id, value, look),
	...{ kind: 'control', role }
});
/** One row as the page shows it: its look, where it is, and how many times it is shown. */
const seen = (look?: object, edges = [0, 0, 60, 20], count = 1) => ({
	...{ ok: true, seen: 'visible', count, edges },
	...(look ? { look } : {})
});

/**
 * The tester over a page whose sight it is told: no browser and no project, so each case states
 * the rows the build fixed and what Chromium would answer. Only look and box failures are read.
 */
async function judged(part: object, sight: object) {
	const renderer = {
		project: { root: '.', styles: [], html: '' },
		part: async () => ({ html: () => ({ head: '', body: '' }) }),
		styles: async () => ''
	};
	const page = { look: async () => ({ values: [], built: null, texts: [], ...sight }) };
	const rows = { part: 'Page', rows: [], ...part };
	const input = { repo: '.', kind: 'page', target: 'Page.svelte', rows, out: '.', stem: 'page' };
	const report = await judgePart(input as never, { renderer, page } as unknown as PartTools);
	return report.failures
		.filter(({ check }) => check === 'look' || check === 'surface')
		.map((failure) => [failure.row, failure.expected, failure.seen]);
}
const asDesigned = 'as the design has it';

describe('struck text against the approved artboard', () => {
	const bread = text('e181', 'Bread', { struck: true });
	const milk = text('e92', 'Oat milk', { struck: false });

	test('a text is struck in the build when the design strikes it, and only then', async () => {
		const rows = [bread, milk];
		const swapped = { rows: [seen({ struck: false }), seen({ struck: true })] };
		expect(await judged({ rows }, swapped)).toEqual([
			['e181', `"Bread" struck through, ${asDesigned}`, 'no line through it'],
			['e92', `"Oat milk" with no line through it, ${asDesigned}`, 'struck through']
		]);
		const same = { rows: [seen({ struck: true }), seen({ struck: false })] };
		expect(await judged({ rows }, same)).toEqual([]);
	});

	test('a row shown twice, a row without a look and a look not seen are left alone', async () => {
		const twice = seen({ struck: false }, [0, 0, 60, 20], 2);
		expect(await judged({ rows: [bread] }, { rows: [twice] })).toEqual([]);
		expect(
			await judged({ rows: [text('e181', 'Bread')] }, { rows: [seen({ struck: false })] })
		).toEqual([]);
		expect(await judged({ rows: [bread] }, { rows: [seen()] })).toEqual([]);
	});

	test('a struck text that is no row is judged only when the part shows it once', async () => {
		const struck = [
			{ id: 'e181', value: 'Bread' },
			{ id: 'e192', value: 'Eggs' }
		];
		expect(await judged({ struck }, { rows: [], struck: [false, null] })).toEqual([
			['e181', `"Bread" struck through, ${asDesigned}`, 'no line through it']
		]);
		expect(await judged({ struck }, { rows: [], struck: [true, true] })).toEqual([]);
		expect(await judged({ struck }, { rows: [] })).toEqual([]);
	});
});

describe('the border and fill of a control against the approved artboard', () => {
	const link = (look: object) => control('link', 'e237', 'Add an agent', look);
	const add = 'link "Add an agent"';

	test('dashed in the design is dashed in the build, and the reverse', async () => {
		const solid = { rows: [seen({ border: 'solid' })] };
		const dashed = { rows: [seen({ border: 'dashed' })] };
		expect(await judged({ rows: [link({ border: 'dashed' })] }, solid)).toEqual([
			['e237', `${add} with a dashed border, ${asDesigned}`, 'a solid border']
		]);
		expect(await judged({ rows: [link({ border: 'none' })] }, dashed)).toEqual([
			['e237', `${add} with no dashed border, ${asDesigned}`, 'a dashed border']
		]);
		expect(await judged({ rows: [link({ border: 'dashed' })] }, dashed)).toEqual([]);
		// Solid against none is not judged: a design box and a built hit area differ freely.
		expect(await judged({ rows: [link({ border: 'none' })] }, solid)).toEqual([]);
	});

	test('a filled control shows a colour of the same family, 45 degrees either way', async () => {
		const yellow = [link({ fill: { hue: 44 } })];
		// The design's own primary is hue 44, the Hub's light primary hue 42: one colour.
		expect(await judged({ rows: yellow }, { rows: [seen({ hues: [42] })] })).toEqual([]);
		expect(await judged({ rows: yellow }, { rows: [seen({ hues: [200, 89] })] })).toEqual([]);
		expect(await judged({ rows: yellow }, { rows: [seen({ hues: [163, 90] })] })).toEqual([
			[
				'e237',
				`${add} filled yellow (hue 44), ${asDesigned}`,
				'filled green (hue 163), green (hue 90)'
			]
		]);
		expect(await judged({ rows: yellow }, { rows: [seen({ hues: [] })] })).toEqual([
			['e237', `${add} filled yellow (hue 44), ${asDesigned}`, 'no strong colour on it']
		]);
	});

	test('an unfilled control shows no strong colour; a tint is not one', async () => {
		const plain = [link({ fill: 'none' })];
		const filled = { rows: [seen({ fill: { hue: 42 }, hues: [42] })] };
		expect(await judged({ rows: plain }, filled)).toEqual([
			['e237', `${add} not filled with a colour, ${asDesigned}`, 'filled yellow (hue 42)']
		]);
		expect(await judged({ rows: plain }, { rows: [seen({ fill: 'none', hues: [] })] })).toEqual([]);
		expect(await judged({ rows: plain }, { rows: [seen({ hues: [] })] })).toEqual([]);
	});
});

describe('the colours a crop paints', () => {
	const paints = [{ id: 'e205', hue: 163, box }];
	const painted = 'something painted green (hue 163), as the design paints this element';

	test('each is painted somewhere in the part, in the same family of hues', async () => {
		expect(await judged({ paints }, { rows: [], fills: [42] })).toEqual([
			['e205', painted, 'painted here: yellow (hue 42)']
		]);
		expect(await judged({ paints }, { rows: [], fills: [] })).toEqual([
			['e205', painted, 'no strong colour painted']
		]);
		expect(await judged({ paints }, { rows: [], fills: [42, 158] })).toEqual([]);
		expect(await judged({ paints }, { rows: [] })).toEqual([]);
	});

	test('a painted control that already failed as a row is told once', async () => {
		const toggle = control('switch', 'e216', 'Show on Home', { fill: { hue: 163 } });
		const part = { rows: [toggle], paints: [{ id: 'e216', hue: 163, box }] };
		const brown = { rows: [seen({ hues: [42] })], fills: [42] };
		expect(await judged(part, brown)).toHaveLength(1);
	});
});

describe('the boxes the design draws around rows', () => {
	const rows = [text('e77', 'To do'), text('e168', 'Done'), text('e199', 'Progress')];
	const surfaces = [{ id: 'e75', box, rows: ['e77', 'e168'] }];
	const at = [seen(undefined, [20, 20, 80, 40]), seen(undefined, [20, 300, 80, 320])];
	const beside = seen(undefined, [500, 20, 580, 40]);
	const card = 'as the design draws e75';

	test('a built box holds the first row and nothing from outside; the others lie in one too', async () => {
		const whole = { rows: [...at, beside], surfaces: [[10, 10, 400, 330]] };
		expect(await judged({ rows, surfaces }, whole)).toEqual([]);
		// Within a pixel a row still lies inside.
		const tight = { rows: [...at, beside], surfaces: [[21, 21, 79, 319]] };
		expect(await judged({ rows, surfaces }, tight)).toEqual([]);
		const split = {
			rows: [...at, beside],
			surfaces: [
				[10, 10, 400, 200],
				[10, 290, 400, 330]
			]
		};
		expect(await judged({ rows, surfaces }, split)).toEqual([
			['e75:e168', `"Done" inside the same box as "To do", ${card}`, 'drawn outside that box']
		]);
	});

	test('a box that also holds a row from outside is not that box', async () => {
		const page = { rows: [...at, beside], surfaces: [[0, 0, 1440, 900]] };
		expect(await judged({ rows, surfaces }, page)).toEqual([
			[
				'e75',
				`a box drawn around "To do" and the rows the design boxes with it, ${card}`,
				'no border, shadow or background holds it without rows from outside that box'
			]
		]);
		expect(await judged({ rows, surfaces }, { rows: [...at, beside] })).toEqual([]);
	});

	test('at most twelve are told', async () => {
		const many = Array.from({ length: 15 }, (_, index) => text(`e${index}`, `Row ${index}`));
		const sights = many.map((_, index) => seen(undefined, [0, index * 30, 60, index * 30 + 20]));
		const one = { rows: sights, surfaces: [[0, 0, 60, 20]] };
		const all = [{ id: 'e99', box, rows: many.map((row) => row.id) }];
		expect(await judged({ rows: many, surfaces: all }, one)).toHaveLength(12);
	});
});

describe('repeated status badges against the approved artboard', () => {
	test('unanimous repeated badges fail look when rendered with the wrong token', async () => {
		const fineLook = {
			paint: ['--hx-color-success-soft'],
			style: { background: 'rgb(218,247,237)', colour: 'rgb(12,102,69)' }
		};
		const rows = [text('e179', 'Fine', fineLook), text('e184', 'Fine', fineLook)];
		const wrong = seen(
			{ paint: { painted: [], unknown: [], ground: 'rgba(242, 84, 91, 0.12)' } },
			[0, 0, 40, 20],
			2
		);
		const fails = await judged({ rows }, { rows: [wrong, wrong] });
		expect(fails).toEqual([
			[
				'e179',
				'"Fine" on a background of --hx-color-success-soft, as the design has it',
				'its background is rgba(242, 84, 91, 0.12)'
			]
		]);
		const right = seen(
			{
				paint: {
					painted: ['--hx-color-success-soft'],
					unknown: [],
					ground: 'rgba(29, 179, 125, 0.16)'
				}
			},
			[0, 0, 40, 20],
			2
		);
		expect(await judged({ rows }, { rows: [right, right] })).toEqual([]);
	});

	test('painted badges sharing text with an unpainted heading fail when their background is absent', async () => {
		const heading = text('e132', 'Blocked', { style: { colour: 'rgb(13,26,38)' } });
		const badgeLook = {
			paint: ['--hx-color-warning-soft'],
			style: { background: 'rgb(253,243,228)', colour: 'rgb(110,76,18)' }
		};
		const rows = [heading, text('e139', 'Blocked', badgeLook), text('e144', 'Blocked', badgeLook)];
		const sightRow = seen({}, [0, 0, 60, 20], 3);
		const missing = await judged(
			{ rows },
			{ rows: [sightRow, sightRow, sightRow], colours: ['rgb(242,245,250)', 'rgb(253,234,235)'] }
		);
		expect(missing).toEqual([
			[
				'e139',
				'"Blocked" painted rgb(253,243,228) (--hx-color-warning-soft), as the design paints it',
				'painted here: rgb(242,245,250), rgb(253,234,235)'
			]
		]);
		const present = await judged(
			{ rows },
			{ rows: [sightRow, sightRow, sightRow], colours: ['rgb(242,245,250)', 'rgb(253,243,228)'] }
		);
		expect(present).toEqual([]);
	});
});
