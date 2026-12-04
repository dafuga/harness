import { describe, expect, test } from 'vitest';
import {
	missingTokenBlock,
	partColours,
	withColourTokens
} from '../../../src/commands/development-tooling/build-command/buildColourTokens';
import { designTree } from '../../../src/commands/development-tooling/build-command/buildDesignTree';
import type { PartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { partStyles } from '../../../src/commands/development-tooling/build-command/buildPartStyles';
import { styleBrief } from '../../../src/commands/development-tooling/build-command/buildStyleBrief';
import { styleMisses } from '../../../src/commands/development-tooling/build-command/part-tester/partStyleChecks';

/** The Hub's light theme, as far as the Answer textarea of HubOtherAnswerDialog draws it. */
const theme = {
	'--hx-color-text': 'rgb(13,26,38)',
	'--hx-color-text-muted': 'rgb(86,96,106)',
	'--hx-color-primary': 'rgb(117,82,0)',
	'--hx-color-surface-card': 'rgb(250,252,254)',
	'--hx-color-primary-line-strong': 'rgb(226,194,98)'
};
const box = { x: 945, y: 188, width: 471, height: 280 };
/** `box-shadow: 0 0 0 3px color-mix(in srgb, var(--hx-color-primary) 16%, transparent)`, on white. */
const ring = { width: 3, colour: 'rgb(233,227,214)', solid: 'rgb(117,82,0)', share: 16 };
/** e198 as the approved artboard draws it: `::placeholder {color: var(--muted)}` is #6f7683. */
const drawn = {
	...{ width: 471, height: 280, background: 'rgb(250,252,254)', radius: 10 },
	border: { width: 1, line: 'solid', colour: 'rgb(226,194,98)' },
	...{ padding: [12, 14, 12, 14], placeholder: 'rgb(111,118,131)', ring }
};
const answer: PartRows = {
	...{ part: 'Answer textarea', box, style: { id: 'e198', ...drawn } },
	rows: [{ id: 'e198', kind: 'control', role: 'textbox', value: 'Write your answer…', box }]
};
const named = () => withColourTokens({ parts: [answer], page: [] }, theme).parts[0];

describe("the theme tokens of a field's placeholder and ring", () => {
	test('the placeholder takes the nearby text token; the ring the token it mixes', () => {
		const colours = partColours(answer, theme);
		expect(colours).toContainEqual({
			...{ use: 'placeholder', colour: 'rgb(111,118,131)' },
			...{ token: '--hx-color-text-muted', replacement: 'rgb(86,96,106)' }
		});
		expect(colours).toContainEqual({
			...{ use: 'ring', colour: 'rgb(117,82,0)', token: '--hx-color-primary', share: 16 }
		});
	});

	test('the contract holds the placeholder on the value of its token, as every text colour', () => {
		expect(named().style).toMatchObject({ placeholder: 'rgb(86,96,106)', ring });
	});

	test('a ring mixed from a nearby line token is judged on what that token gives', () => {
		const { '--hx-color-primary': gold, ...rest } = theme;
		const near = { ...rest, '--hx-color-focus-line': 'rgb(120,84,2)' };
		const [part] = withColourTokens({ parts: [answer], page: [] }, near).parts;
		expect(gold).toBe(ring.solid);
		expect(part.style?.ring).toEqual({
			...{ width: 3, colour: 'rgb(233,228,215)', solid: 'rgb(120,84,2)', share: 16 }
		});
	});

	test('a placeholder or ring colour no token has stops the build before any part', () => {
		const { '--hx-color-primary': gold, '--hx-color-text-muted': muted, ...rest } = theme;
		const without = (left: Record<string, string>) =>
			missingTokenBlock(withColourTokens({ parts: [answer], page: [] }, left), 'Other answer');
		expect(without({ ...rest, '--hx-color-text-muted': muted })).toContain('ring #755200');
		expect(without({ ...rest, '--hx-color-primary': gold })).toContain('placeholder #6f7683');
		expect(missingTokenBlock({ parts: [named()] }, 'Other answer')).toBeUndefined();
	});
});

describe('the style of a built field against its design', () => {
	const design = { placeholder: 'rgb(86,96,106)', ring };
	const said = (built: object) => styleMisses(design, built);

	test('the same placeholder colour and ring pass, a ring within 1px too', () => {
		expect(said(design)).toEqual([]);
		expect(said({ ...design, ring: { ...ring, width: 4 } })).toEqual([]);
	});

	test('another placeholder colour fails, as another text colour does', () => {
		expect(said({ ...design, placeholder: 'rgb(13,26,38)' })).toEqual([
			['placeholder colour rgb(86,96,106)', 'placeholder colour rgb(13,26,38)']
		]);
		// The board's own grey is 9.5 (CIE76) from the theme's: a literal copy of it is another colour.
		expect(said({ ...design, placeholder: 'rgb(111,118,131)' })).toHaveLength(1);
		expect(said({ ring })).toEqual([['placeholder colour rgb(86,96,106)', 'no placeholder shown']]);
	});

	test('a field without the ring, or with another ring, fails', () => {
		const wanted = 'ring 3px rgb(233,227,214)';
		expect(said({ placeholder: design.placeholder })).toEqual([[wanted, 'no ring']]);
		expect(said({ ...design, ring: { width: 1, colour: ring.colour } })).toEqual([
			[wanted, 'ring 1px rgb(233,227,214)']
		]);
		expect(said({ ...design, ring: { width: 3, colour: 'rgb(210,214,220)' } })).toEqual([
			[wanted, 'ring 3px rgb(210,214,220)']
		]);
	});

	test('a contract without the facts judges a field as before', () => {
		expect(styleMisses({}, { placeholder: 'rgb(13,26,38)', ring })).toEqual([]);
	});

	test("a focused field: the browser's own outline over the design's ring fails", () => {
		// Candidate 3c17303522, focused as the design draws it, showed the browser's blue outline.
		const outline = 'auto 1px rgb(0,95,204)';
		const focused = { ...design, outline: 'none' };
		expect(styleMisses(focused, focused)).toEqual([]);
		expect(styleMisses(focused, { ...design, outline })).toEqual([
			['no outline', `outline ${outline}`]
		]);
		expect(styleMisses({ ...design, outline }, focused)).toEqual([
			[`outline ${outline}`, 'no outline']
		]);
		expect(styleMisses({ ...design, outline }, { ...design, outline: 'solid 2px red' })).toEqual(
			[]
		);
		// A field the design does not draw focused, or an older contract, names no outline: none is judged.
		expect(styleMisses(design, { ...design, outline })).toEqual([]);
	});
});

describe('what the worker of a field is told', () => {
	test('the placeholder colour and the ring, each with its token', () => {
		const [style, colours] = styleBrief(named());
		expect(style).toContain('placeholder rgb(86,96,106)');
		expect(style).toContain('ring 3px rgb(233,227,214)');
		expect(style).toContain(
			'A placeholder is judged on its colour (::placeholder, opacity 1), a ring on its width within 1px and its colour: draw the ring as a box-shadow that only spreads (0 0 0 <width>), never as a border or an outline.'
		);
		expect(colours).toContain(
			'- placeholder: var(--hx-color-text-muted) = #56606a (board #6f7683)'
		);
		expect(colours).toContain(
			'- ring: color-mix(in srgb, var(--hx-color-primary) 16%, transparent)'
		);
	});

	test('a field drawn focused: the worker is told that the outline counts', () => {
		const row = { ...answer.rows[0], look: { focused: true as const } };
		const style = { id: 'e198', ...drawn, outline: 'none' };
		const focused = { ...answer, style, rows: [row] };
		const [part] = withColourTokens({ parts: [focused], page: [] }, theme).parts;
		const brief = styleBrief(part).join('\n');
		expect(brief).toContain('ring 3px rgb(233,227,214), no outline');
		expect(brief).toContain(
			"The browser's own focus outline is read and pictured too: write `outline: none` on the focused field unless the style above names an outline."
		);
	});

	test('a part without a field is told nothing of either', () => {
		const { placeholder, ring: none, ...plain } = drawn;
		const [style] = styleBrief({ ...answer, style: { id: 'e198', ...plain } });
		expect([placeholder, none].length).toBe(2);
		expect(style).not.toContain('placeholder');
		expect(style).not.toContain('ring');
	});
});

describe('the facts of a field that is not the crop root', () => {
	test('stay on its row, also when the field paints no box of its own', () => {
		const element = { parent: 'e1', role: '', label: 'Search', text: '', rect: box };
		const elements = [
			{ ...element, id: 'e1', parent: '', tag: 'div', label: '' },
			{ ...element, id: 'e2', tag: 'input' }
		];
		const looks = new Map([['e2', { style: { placeholder: 'rgb(86,96,106)', ring } }]]);
		const source = { looks, tree: designTree(elements), gone: new Map() };
		const row = { id: 'e2', kind: 'control' as const, role: 'textbox', value: 'Search', box };
		const part = partStyles<PartRows>(
			{ part: 'Search', box, rows: [row] },
			['e1'],
			source as never
		);
		expect(part.rows[0].look?.style).toEqual({ placeholder: 'rgb(86,96,106)', ring });
	});

	test('with the outline of one the design draws focused', () => {
		const element = { id: 'e2', parent: 'e1', tag: 'input', role: '', label: 'Search', text: '' };
		const elements = [{ ...element, id: 'e1', parent: '', tag: 'div', rect: box }];
		const looks = new Map([['e2', { style: { ring, outline: 'none' } }]]);
		const tree = designTree([...elements, { ...element, rect: box }]);
		const row = { id: 'e2', kind: 'control' as const, role: 'textbox', value: 'Search', box };
		const part = partStyles<PartRows>({ part: 'Search', box, rows: [row] }, ['e1'], {
			looks,
			tree,
			gone: new Map()
		} as never);
		expect(part.rows[0].look?.style).toEqual({ ring, outline: 'none' });
	});
});
