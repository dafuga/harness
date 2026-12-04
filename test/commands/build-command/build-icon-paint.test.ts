import { describe, expect, test } from 'vitest';
import {
	missingTokenBlock,
	withColourTokens
} from '../../../src/commands/development-tooling/build-command/buildColourTokens';
import { lookBrief } from '../../../src/commands/development-tooling/build-command/buildLookBrief';
import { withLooks } from '../../../src/commands/development-tooling/build-command/buildPartLooks';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import type { DesignElement } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { lookFailures } from '../../../src/commands/development-tooling/build-command/part-tester/partLookChecks';
import { marks, seen } from './iconPaintFixture';

const page = 'HubAccountMenuDialog';
const part = (name: string, usedBy: string[]) => ({ name, description: name, usedBy, image: null });
const el = (id: string, parent: string, tag: string, text = '', label = ''): DesignElement => ({
	...{ id, parent, tag, role: '', label, text },
	rect: { x: 0, y: 0, width: 20, height: 20 }
});
const look = (more: object = {}) => ({ struck: false, border: 'none', surface: false, ...more });
const side = (px: number) => ({ width: px, height: px });
const icon = (mark: string, points: number[], colour: string, px: number) =>
	look({ icon: { mark, points, colour, size: side(px) } });
const [tick, folder, chevron] = [
	[0, 56, 33, 89, 100, 11],
	[0, 0, 100, 0, 100, 100, 0, 100],
	[0, 0, 50, 50, 0, 100]
];
const tile = { width: 34, height: 34, background: seen.beige, radius: 8 };
const line = { width: 1, line: 'solid', colour: 'rgb(207,214,224)' };

/** The step (e1) and the menu row (e11) of the icon fixture, as a plan and an artboard reading hold them. */
const elements = [
	...[el('e1', '', 'div'), el('e2', 'e1', 'svg'), el('e5', 'e1', 'span', 'Step title')],
	...[el('e11', '', 'a'), el('e12', 'e11', 'span'), el('e13', 'e12', 'svg')],
	...[el('e15', 'e11', 'span', 'Projects'), el('e16', 'e11', 'svg')]
];
const looks = {
	e1: look({ border: 'solid', surface: true, style: { ...side(44), border: line, radius: 8 } }),
	e2: icon(marks.done, tick, seen.green, 18),
	e5: look({ size: 14, lines: 1, style: { colour: seen.ink, fontSize: 14, fontWeight: 400 } }),
	e11: look(),
	e12: look({ style: { ...tile, padding: [8, 8, 8, 8] } }),
	e13: icon(marks.folder, folder, seen.gold, 18),
	e15: look({ size: 15, lines: 1, style: { colour: seen.ink, fontSize: 15, fontWeight: 500 } }),
	e16: icon(marks.chevron, chevron, seen.muted, 16)
};

/** The parts as the contract stage fixes them from a tree and what the artboard draws. */
function fixed(tree: DesignElement[], drawn: object, roots: Record<string, string[]>) {
	const names = Object.keys(roots);
	const input = {
		...{ main: [part(page, [])], shared: names.map((name) => part(name, [page])), data: [] },
		visual: [
			{ name: page, elementIds: [] },
			...names.map((name) => ({ name, elementIds: roots[name] }))
		],
		elements: tree
	};
	return withLooks(buildPartRows(input), input, new Map(Object.entries(drawn)) as never);
}
const rows = fixed(elements, looks, { 'Step row': ['e1'], 'Menu link row': ['e11'] });
const named = (name: string, from = rows) => from.parts.find((entry) => entry.part === name)!;
const iconsOf = (name: string, from = rows) =>
	(named(name, from).icons ?? []) as { id: string; tile?: object; colour?: string }[];

const theme = {
	...{ '--hx-color-success-ink': seen.green, '--hx-color-text-muted': seen.muted },
	...{ '--hx-color-primary': seen.gold, '--hx-color-surface-sunken': seen.beige },
	...{ '--hx-color-text': seen.ink, '--hx-color-border': 'rgb(207,214,224)' }
};

describe('the icons a contract names', () => {
	test('each icon keeps the colour and the size the artboard draws it in', () => {
		expect(iconsOf('Step row')).toMatchObject([{ id: 'e2', colour: seen.green, size: side(18) }]);
		expect(iconsOf('Menu link row')).toMatchObject([
			{ id: 'e13', colour: seen.gold, size: side(18) },
			{ id: 'e16', colour: seen.muted, size: side(16) }
		]);
	});

	test('a box painted around an icon alone is its tile: the box it paints, not its padding', () => {
		const [onTile, chevronIcon] = iconsOf('Menu link row');
		expect(onTile.tile).toEqual({ id: 'e12', ...tile });
		// The row holds the label too, and the step's tick lies in the part's own box: no tile.
		expect(chevronIcon.tile).toBeUndefined();
		expect(iconsOf('Step row')[0].tile).toBeUndefined();
	});

	test('a box of two icons, a box that is a named control, and a box with words are no tile', () => {
		const box = look({ style: tile });
		const pair = [el('e1', '', 'div'), el('e2', 'e1', 'span'), el('e3', 'e2', 'svg')];
		const two = [...pair, el('e4', 'e2', 'svg')];
		const both = { e1: look(), e2: box, e3: looks.e13, e4: looks.e16 };
		expect(iconsOf('Bar', fixed(two, both, { Bar: ['e1'] })).map((own) => own.tile)).toEqual([
			...[undefined, undefined]
		]);
		// An icon-only button is a control row: its box is judged as that row's style.
		const button = [pair[0], el('e2', 'e1', 'button', '', 'Close'), pair[2]];
		expect(iconsOf('Bar', fixed(button, both, { Bar: ['e1'] }))[0].tile).toBeUndefined();
		const worded = [pair[0], el('e2', 'e1', 'span', 'New'), pair[2]];
		expect(iconsOf('Bar', fixed(worded, both, { Bar: ['e1'] }))[0].tile).toBeUndefined();
		// The same box around the one icon, with no name and no words, is its tile.
		expect(iconsOf('Bar', fixed(pair, both, { Bar: ['e1'] }))[0].tile).toEqual({
			id: 'e2',
			...tile
		});
	});
});

describe('the theme token of an icon colour and of a tile', () => {
	const tokened = withColourTokens(rows, theme);

	test('each is named in the colours of its part, an icon colour as an icon', () => {
		expect(named('Menu link row', tokened).colours).toEqual([
			{ use: 'text', colour: seen.ink, token: '--hx-color-text' },
			{ use: 'icon', colour: seen.gold, token: '--hx-color-primary' },
			{ use: 'background', colour: seen.beige, token: '--hx-color-surface-sunken' },
			{ use: 'icon', colour: seen.muted, token: '--hx-color-text-muted' }
		]);
		expect(missingTokenBlock(tokened, page)).toBeUndefined();
	});

	test('an icon colour or a tile colour no theme token has stops the build before any part', () => {
		const { '--hx-color-primary': gold, '--hx-color-surface-sunken': beige, ...rest } = theme;
		expect([gold, beige]).toEqual([seen.gold, seen.beige]);
		const block = missingTokenBlock(withColourTokens(rows, rest), page);
		expect(block).toContain(`The design of ${page} draws 2 colours no token`);
		expect(block).toContain('icon #755200 (the design draws it with no token');
		expect(block).toContain('background #f2efe3 (the design draws it with no token');
	});

	test('an icon colour a nearby text token stands for is judged on that token', () => {
		const near = { ...theme, '--hx-color-success-ink': 'rgb(30,120,76)' };
		const step = named('Step row', withColourTokens(rows, near));
		expect(step.colours).toContainEqual({
			...{ use: 'icon', colour: seen.green },
			...{ token: '--hx-color-success-ink', replacement: 'rgb(30,120,76)' }
		});
		expect(iconsOf('Step row', { parts: [step] } as never)[0].colour).toBe('rgb(30,120,76)');
	});
});

describe('what a worker is told of an icon', () => {
	const tokened = withColourTokens(rows, theme);
	const told = (name: string) => lookBrief(named(name, tokened)).join('\n');

	test('its size, its colour as the token to write, and its tile', () => {
		expect(told('Menu link row')).toContain(
			`- icon (e13): ${marks.folder}; 18x18px; colour var(--hx-color-primary) = #755200; on a tile (e12) of 34x34px, background var(--hx-color-surface-sunken) = #f2efe3, radius 8px`
		);
		expect(told('Menu link row')).toContain(
			`- icon (e16): ${marks.chevron}; 16x16px; colour var(--hx-color-text-muted) = #5b6673`
		);
		expect(told('Step row')).toContain(
			`- icon (e2): ${marks.done}; 18x18px; colour var(--hx-color-success-ink) = #1f7a4d`
		);
	});

	test('the rule no longer allows any box, and says what each fact asks for', () => {
		expect(told('Step row')).not.toContain('in any box');
		expect(told('Step row')).toContain(
			'An icon listed with a size is drawn at that size (within 1px or 8 percent)'
		);
		expect(told('Step row')).toContain('currentColor');
		expect(told('Menu link row')).toContain('An icon listed on a tile sits alone in a box');
	});

	test('a contract written before icons had a colour is told as before', () => {
		const older = {
			part: 'Step row',
			rows: [],
			icons: [{ id: 'e2', mark: marks.done, points: tick }]
		};
		const said = lookBrief(older as never).join('\n');
		expect(said).toContain(`- icon (e2): ${marks.done}\n`);
		expect(said).toContain('in any box and line width');
	});
});

describe('a built icon against the colour, size and tile of its design', () => {
	const [wanted] = iconsOf('Menu link row');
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

	test('the same colour, size and tile pass, a pixel of size apart too', () => {
		expect(judged([built()])).toEqual([]);
		expect(judged([built({ size: side(17) })])).toEqual([]);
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
