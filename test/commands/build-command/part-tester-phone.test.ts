import { describe, expect, test } from 'vitest';
import { withPhone } from '../../../src/commands/development-tooling/build-command/designPhone';
import { judgePart } from '../../../src/commands/development-tooling/build-command/part-tester/judgePart';
import { askedLayouts } from '../../../src/commands/development-tooling/build-command/part-tester/partLayoutUse';
import type { PartTools } from '../../../src/commands/development-tooling/build-command/part-tester/partTester.types';

const at = (x: number, y: number, width = 60, height = 20) => ({ x, y, width, height });
const text = (id: string, value: string, box = at(0, 0)) => ({ id, kind: 'text', value, box });
const control = (role: string, id: string, value: string, box = at(0, 0)) => ({
	...text(id, value, box),
	...{ kind: 'control', role }
});
/** One row as the page shows it at some size: where it is, or why a person cannot see it. */
const seen = (edges = [0, 0, 60, 20]) => ({ ok: true, seen: 'visible', count: 1, edges });
const unseen = { ok: false, seen: 'not in the page', count: 0, edges: null };
const view = '390x844';

const desktop = [
	text('e49', 'Groceries'),
	control('link', 'e68', 'Edit list'),
	text('e77', 'To do')
];
const phone = {
	...{ width: 390, height: 844, absent: ['e68', 'e77'] },
	rows: [
		text('p1', 'Groceries', at(70, 28)),
		text('p2', '5 of 12 done', at(290, 110)),
		control('textbox', 'p3', 'Add an item', at(16, 740, 270, 44)),
		control('button', 'p4', 'Add', at(294, 740, 80, 44))
	]
};
const placed = [seen([70, 28, 130, 48]), seen([290, 110, 350, 130])];
const field = [seen([16, 740, 286, 784]), seen([294, 740, 374, 784])];

/** The page built as the phone artboard: only its heading is kept from the desktop rows. */
const good = {
	stacked: { rows: [seen(), unseen, unseen] },
	phone: { rows: [...placed, ...field] }
};

/**
 * The tester over a page whose sight it is told at each size: no browser and no project. A page
 * or section is looked at once at the desktop size, then at the phone size with its desktop rows
 * (`stacked`) and, when the build fixed phone rows, once more with those (`phone`).
 */
async function judged(part: object, sights: { stacked?: object; phone?: object }, kind = 'page') {
	const renderer = {
		project: { root: '.', styles: [], html: '' },
		part: async () => ({ html: () => ({ head: '', body: '' }) }),
		styles: async () => ''
	};
	const rows = { part: 'Page', rows: desktop, ...part };
	const blank = { values: [], built: null, texts: [] };
	const told = { ...good, ...sights };
	const looks: string[] = [];
	const page = {
		look: async (look: { viewport: { width: number }; rows: object[]; shot: string }) => {
			looks.push(look.shot.split('/').at(-1)!);
			if (look.viewport.width > 600) return { ...blank, rows: look.rows.map(() => seen()) };
			return { ...blank, ...(look.rows === rows.rows ? told.stacked : told.phone) };
		}
	};
	const input = { repo: '.', kind, target: 'Page.svelte', rows, out: '.', stem: 'page', props: {} };
	const report = await judgePart(input as never, { renderer, page } as unknown as PartTools);
	const failures = report.failures
		.filter((failure) => failure.viewport === view)
		.map(({ row, check, expected, seen }) => [row, check, expected, seen]);
	return { failures, notes: report.notes, looks };
}

describe('the page at the phone size against the approved phone artboard', () => {
	test('every row of the phone artboard is shown there', async () => {
		const built = await judged({ phone }, {});
		expect(built.failures).toEqual([]);
		expect(built.looks.slice(0, 3)).toEqual([
			'page.example-1440x900.png',
			'page.example-390x844.png',
			'page.phone-390x844.png'
		]);
		expect(built.notes).toContain(
			'At 390x844 the 4 rows of the approved phone artboard were judged; 2 desktop elements it leaves out must not be shown there.'
		);
		// Run 114: the page at 390 wide was the desktop stack, without the phone's own progress line.
		const stack = { rows: [placed[0], unseen, ...field] };
		expect((await judged({ phone }, { phone: stack })).failures).toEqual([
			[
				'p2',
				'phone',
				'"5 of 12 done" shown at the phone size, as the phone design has it',
				'not in the page'
			]
		]);
	});

	test('rows the phone artboard stacks or sets side by side cannot be built otherwise', async () => {
		const three = (sight: object) =>
			judged({ phone }, { phone: sight }).then(({ failures }) =>
				failures.map((failure) => failure.slice(0, 3))
			);
		const upside = [seen([70, 800, 130, 820]), placed[1], ...field];
		expect(await three({ rows: upside })).toEqual([
			['p1>p3', 'order', '"Groceries" above textbox "Add an item", as the design has them']
		]);
		const stacked = [...placed, seen([16, 740, 374, 784]), seen([16, 790, 96, 834])];
		const beside = 'textbox "Add an item" left of button "Add", on one line as the design has them';
		expect(await three({ rows: stacked })).toEqual([['p3|p4', 'beside', beside]]);
	});

	test('a desktop row the phone artboard leaves out cannot be shown at the phone size', async () => {
		const shown = { rows: [seen(), seen(), unseen] };
		expect((await judged({ phone }, { stacked: shown })).failures).toEqual([
			[
				'e68',
				'phone',
				'link "Edit list" not shown at the phone size: the phone design leaves it out',
				'shown, as on the desktop'
			]
		]);
		// A page without phone facts keeps every desktop row it likes at the phone size.
		const older = await judged({}, { stacked: shown });
		expect(older.failures).toEqual([]);
		expect(older.notes[0]).toContain('At 390x844 rows and order were not judged');
		expect(older.looks).not.toContain('page.phone-390x844.png');
	});
});

describe('a section at the phone size against its share of the phone artboard', () => {
	test('a section the phone artboard shows nothing of cannot show its desktop rows there', async () => {
		// Run 122: 'To do' stayed on the phone inside a section, and only the page was refused for it.
		const none = { width: 390, height: 844, rows: [], absent: ['e49', 'e68', 'e77'] };
		const hidden = { stacked: { rows: [unseen, unseen, unseen] }, phone: { rows: [] } };
		const gone = await judged({ phone: none }, hidden, 'section');
		expect(gone.failures).toEqual([]);
		expect(gone.notes).toContain(
			'At 390x844 the 0 rows of the approved phone artboard were judged; 3 desktop elements it leaves out must not be shown there.'
		);
		const kept = { stacked: { rows: [unseen, unseen, seen()] }, phone: { rows: [] } };
		expect((await judged({ phone: none }, kept, 'section')).failures).toEqual([
			[
				'e77',
				'phone',
				'"To do" not shown at the phone size: the phone design leaves it out',
				'shown, as on the desktop'
			]
		]);
	});
});

describe('sideways scroll at the phone size', () => {
	const wide = { ...good.stacked, wide: 399, over: '"Add an agent" ends at x 399' };
	const failure = [
		'Page.svelte',
		'phone',
		'no sideways scroll at 390px wide',
		'the page is 399px wide: "Add an agent" ends at x 399'
	];

	test('a page or a section wider than the phone cannot pass, with or without phone rows', async () => {
		// Run 114: the built page was 399px wide at 390 and scrolled sideways by 9px.
		expect((await judged({ phone }, { stacked: wide })).failures).toEqual([failure]);
		expect((await judged({}, { stacked: wide }, 'section')).failures).toEqual([failure]);
		const fits = { ...good.stacked, wide: 390, over: '' };
		expect((await judged({}, { stacked: fits }, 'section')).failures).toEqual([]);
	});

	test('a component is drawn at its own width and is not looked at at the phone size', async () => {
		const component = await judged({ phone }, { stacked: wide }, 'component');
		expect(component.looks.filter((shot) => shot.includes('390'))).toEqual([]);
		expect(component.failures).toEqual([]);
	});
});

describe('phone layout boxes excluded from section phone row counts', () => {
	test('a repeated label inside PhoneTabBar does not require a section to render it twice', () => {
		const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
		const rows: Parameters<typeof withPhone>[0] = {
			page: [],
			parts: [
				{
					part: 'HubHomePage',
					rows: [{ id: 'e1', kind: 'text', value: 'Home', box: box(0, 0, 50, 20) }]
				},
				{
					part: 'Top bar status chips',
					rows: [{ id: 'e1', kind: 'text', value: 'Home', box: box(0, 0, 50, 20) }]
				},
				{
					part: 'Phone tab bar',
					view: { width: 390, height: 844 },
					box: box(0, 763, 390, 81),
					rows: []
				}
			]
		};
		const sight = {
			texts: [
				{ text: 'Home', edges: [16, 16, 66, 36] as [number, number, number, number] },
				{ text: 'Home', edges: [20, 800, 56, 814] as [number, number, number, number] }
			],
			controls: []
		};
		const sections = [
			{ name: 'Top bar status chips', description: '', usedBy: ['HubHomePage'], image: null }
		];
		const out = withPhone(rows, ['HubHomePage'], { width: 390, height: 844, sight }, sections);
		const section = out.parts.find((part) => part.part === 'Top bar status chips')!;
		const whole = out.parts.find((part) => part.part === 'HubHomePage')!;
		expect(section.phone?.rows.map((row) => [row.value, row.times])).toEqual([['Home', undefined]]);
		expect(whole.phone?.rows.map((row) => [row.value, row.times])).toEqual([['Home', 2]]);
	});

	test('a bare numeric phone badge also present inside another section phrase is not owned by one section', () => {
		const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
		const rows: Parameters<typeof withPhone>[0] = {
			page: [],
			parts: [
				{
					part: 'HubHomePage',
					rows: [
						{ id: 'e1', kind: 'text', value: '2 reminders due', box: box(0, 0, 100, 20) },
						{ id: 'e2', kind: 'text', value: '2', box: box(0, 400, 20, 20) }
					]
				},
				{
					part: 'Top bar status chips',
					rows: [{ id: 'e1', kind: 'text', value: '2 reminders due', box: box(0, 0, 100, 20) }]
				},
				{
					part: 'Work lists',
					rows: [{ id: 'e2', kind: 'text', value: '2', box: box(0, 400, 20, 20) }]
				}
			]
		};
		const sight = {
			texts: [{ text: '2', edges: [323, 11, 329, 22] as [number, number, number, number] }],
			controls: []
		};
		const sections = [
			{ name: 'Top bar status chips', description: '', usedBy: ['HubHomePage'], image: null },
			{ name: 'Work lists', description: '', usedBy: ['HubHomePage'], image: null }
		];
		const out = withPhone(rows, ['HubHomePage'], { width: 390, height: 844, sight }, sections);
		const lists = out.parts.find((part) => part.part === 'Work lists')!;
		const whole = out.parts.find((part) => part.part === 'HubHomePage')!;
		expect(lists.phone?.rows.map((row) => row.value)).toEqual([]);
		expect(whole.phone?.rows.map((row) => row.value)).toEqual(['2']);
	});

	test('a bottom-aligned shared layout keeps its approved phone position', async () => {
		const fixed = {
			page: [],
			parts: [
				{ part: 'Sidebar', view: { width: 1440, height: 960 }, rows: [text('e1', 'Home')] },
				{
					part: 'Phone tab bar',
					view: { width: 390, height: 844 },
					box: at(0, 763, 390, 81),
					rows: [text('e2', 'Home')]
				}
			]
		};
		const layouts = askedLayouts(
			JSON.stringify([
				['Sidebar', 'Sidebar.svelte'],
				['Phone tab bar', 'PhoneTabBar.svelte']
			]),
			fixed as never
		);
		expect(layouts.map((l) => [l.name, Boolean(l.phoneOnly)])).toEqual([
			['Sidebar', false],
			['Phone tab bar', true]
		]);
		const asked: [number, string[]][] = [];
		const renderer = {
			project: { root: '.', styles: [], html: '' },
			part: async () => ({ html: () => ({ head: '', body: '' }) }),
			styles: async () => ''
		};
		const judge = (bottom: number) => {
			const page = {
				look: async (call: {
					viewport: { width: number };
					layouts?: { name: string; target: string; bottom?: number }[];
				}) => {
					if (call.layouts) asked.push([call.viewport.width, call.layouts.map((l) => l.name)]);
					const copies = call.layouts?.map((layout) => ({
						...layout,
						rows: 1,
						marked: true,
						copies: [],
						...(layout.bottom === undefined
							? {}
							: { edge: { expected: layout.bottom, seen: bottom } })
					}));
					return { rows: [], values: [], built: [0, 0, 100, 100], texts: [], copies };
				}
			};
			return judgePart(
				{
					repo: '.',
					kind: 'page',
					target: 'Page.svelte',
					rows: {
						part: 'Page',
						rows: [],
						phone: { width: 390, height: 844, rows: [], absent: [] }
					},
					layouts,
					out: '.',
					stem: 'page'
				} as never,
				{ renderer, page } as unknown as PartTools
			);
		};
		expect((await judge(844)).failures).toEqual([]);
		expect(asked).toEqual([
			[1440, ['Sidebar']],
			[390, ['Phone tab bar']]
		]);
		expect((await judge(804)).failures).toEqual([
			{
				row: 'PhoneTabBar.svelte',
				check: 'phone',
				viewport: '390x844',
				expected: 'Phone tab bar ends at the bottom of the viewport (844px)',
				seen: 'ends at 804px'
			}
		]);
	});

	test('phone-only props shown at phone size pass swap when hidden at desktop', async () => {
		const renderer = {
			project: { root: '.', styles: [], html: '' },
			part: async () => ({
				example: { title: 'Home', tabLabel: 'Home' },
				html: () => ({ head: '', body: '' })
			}),
			styles: async () => ''
		};
		const page = {
			look: async (call: { viewport: { width: number }; values: string[] }) => ({
				rows: [],
				values: call.values.map((v, i) =>
					call.viewport.width <= 480 ? 'text' : i === 0 || v === 'Home' ? 'text' : ''
				),
				built: [0, 0, 100, 100],
				texts: []
			})
		};
		const report = await judgePart(
			{
				repo: '.',
				kind: 'page',
				target: 'Page.svelte',
				rows: { part: 'Page', rows: [], phone: { width: 390, height: 844, rows: [], absent: [] } },
				out: '.',
				stem: 'page'
			} as never,
			{ renderer, page } as unknown as PartTools
		);
		expect(report.failures.filter((f) => f.check === 'swap')).toEqual([]);
	});
});
