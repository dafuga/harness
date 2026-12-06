import { describe, expect, test } from 'vitest';
import type { DesignSight } from '../../../src/commands/development-tooling/build-command/part-tester/designSight.types';
import { narrowBrief } from '../../../src/commands/development-tooling/build-command/buildPhoneBrief';
import type { BuildRows } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { themeBrief } from '../../../src/commands/development-tooling/build-command/buildThemeBrief';
import {
	narrowView,
	withNarrow
} from '../../../src/commands/development-tooling/build-command/designPhone';
import {
	darkFile,
	drawsDark,
	inTheme,
	lightFile,
	sizeName
} from '../../../src/commands/development-tooling/build-command/designSizes';

const meta = (size: string) => `<html><head><meta name="artboard-size" content="${size}" />`;

describe('the three sizes and two themes', () => {
	test('a width is a phone up to 480, a tablet up to 1100 and a desktop beyond', () => {
		expect([390, 480, 481, 834, 1100, 1101, 1440].map(sizeName)).toEqual([
			'phone',
			'phone',
			'tablet',
			'tablet',
			'tablet',
			'desktop',
			'desktop'
		]);
	});

	test('an artboard is read at a narrow size only when it declares one; a Mac window is no tablet', () => {
		expect(narrowView(meta('834x1194'), 'tablet', 'designs/a/ListTablet.html')).toEqual({
			width: 834,
			height: 1194
		});
		expect(narrowView(meta('900x640'), 'tablet', 'designs/a/ListMac.html')).toBeUndefined();
		expect(narrowView(meta('834x1194'), 'phone')).toBeUndefined();
		expect(narrowView('<html></html>', 'tablet')).toBeUndefined();
	});

	test('the dark theme is set on the html element, and only a design that draws it has one', () => {
		const drawn = '<style>:root[data-theme="dark"] { --ink: #fff }</style>';
		expect(drawsDark(drawn)).toBe(true);
		expect(drawsDark('<html data-theme="light"><style>:root { --ink: #000 }</style>')).toBe(false);
		expect(inTheme('<!doctype html><html lang="en" data-theme="light"><p>', 'dark')).toBe(
			'<!doctype html><html data-theme="dark" lang="en"><p>'
		);
		expect(inTheme('<!doctype html><meta charset="utf-8">', 'dark')).toBe(
			'<!doctype html><html data-theme="dark"><meta charset="utf-8">'
		);
		expect(inTheme('<html><p>', 'light')).toBe('<html><p>');
		expect(darkFile('main-0.tablet.png')).toBe('main-0.tablet.dark.png');
		expect(lightFile(darkFile('main-0.png'))).toBe('main-0.png');
		expect(lightFile('main-0.png')).toBe('main-0.png');
	});
});

const at = (x: number, y: number) => ({ x, y, width: 80, height: 20 });
const row = { id: 'e3', kind: 'text' as const, value: 'Done today', box: at(0, 0) };
const gone = { id: 'e9', kind: 'text' as const, value: 'Only on desktop', box: at(0, 40) };
const rows = {
	parts: [{ part: 'Done card', rows: [row, gone] }],
	page: []
} as unknown as BuildRows;
const sight: DesignSight = {
	texts: [{ text: 'Done today', edges: [28, 28, 168, 56] }],
	controls: []
};

describe('the facts of a narrow artboard', () => {
	test('the tablet artboard gives a section its share, with rows of its own names', () => {
		const sections = [{ name: 'Done card', description: '', usedBy: ['Page'] }];
		const design = { width: 834, height: 1194, sight };
		const card = withNarrow(rows, { pages: [], sections }, design, 'tablet').parts[0];
		expect(card.tablet).toMatchObject({ width: 834, rows: [{ id: 't1' }], absent: ['e9'] });
		expect(card.phone).toBeUndefined();
		const told = narrowBrief('section', card, 'tablet').join('\n');
		expect(told).toContain('judged by the shared tester at 834x1194');
		expect(told).toContain('hide them at widths from 601px to 1100px');
		expect(told).toContain('At 834px wide nothing may be wider than the screen');
	});

	test('a design without a tablet artboard leaves the rows and says why', () => {
		const why = 'the approved design has no tablet artboard';
		const read = withNarrow(rows, { pages: [], sections: [] }, { reason: why }, 'tablet');
		expect(read.tablet).toBe(why);
		expect(read.phone).toBeUndefined();
		expect(narrowBrief('section', read.parts[0], 'tablet')).toEqual([]);
	});

	test('a part is told of the dark theme, and of the colours drawn with another token there', () => {
		const ink = { use: 'text' as const, colour: 'rgb(16, 20, 24)', token: '--hx-ink' };
		const night = { use: 'text' as const, colour: 'rgb(242, 245, 250)', token: '--hx-ink' };
		const paint = { use: 'background' as const, colour: 'rgb(22, 32, 43)', token: '--hx-night' };
		const part = { part: 'Done card', rows: [], colours: [ink] };
		expect(themeBrief(part)).toEqual([]);
		const same = themeBrief({ ...part, dark: { ...part, colours: [night] } });
		expect(same).toHaveLength(1);
		expect(same[0]).toContain('data-theme="dark"');
		expect(same[0]).not.toContain('another token');
		const other = themeBrief({ ...part, dark: { ...part, colours: [night, paint] } });
		expect(other[0]).toContain('- background #16202b in dark: --hx-night');
	});
});
