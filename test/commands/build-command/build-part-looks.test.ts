import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { withLooks } from '../../../src/commands/development-tooling/build-command/buildPartLooks';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import type {
	DesignBox,
	DesignElement,
	PartRoots
} from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { artboardDrift } from '../../../src/commands/development-tooling/build-command/designLook';
import type { ElementLook } from '../../../src/commands/development-tooling/build-command/part-tester/partLook.types';
import { fixtureFile } from './partTesterFixture';

/**
 * The header of the approved Reminders design as plan run WL11T6 holds it, as the build's contract
 * stage read it again, and how the artboard draws it. Five of the plan's 181 rectangles differ,
 * all of them here: the build then read no look at all and passed 16 of 16 parts unjudged.
 */
const real = JSON.parse(readFileSync(fixtureFile('reminders-moved.json'), 'utf8')) as {
	visual: PartRoots[];
	elements: DesignElement[];
	fresh: { id: string; rect: DesignBox }[];
	looks: Record<string, ElementLook>;
};

const part = (name: string, usedBy: string[]) => ({ name, description: name, usedBy, image: null });
const page = 'HubRemindersPage';
const input = {
	main: [part(page, []), part('Page title', [page]), part('Attention chips', [page])],
	shared: [part('Attention chip', ['Attention chips'])],
	...{ data: [], visual: real.visual, elements: real.elements }
};
const looks = new Map(Object.entries(real.looks));
const base = buildPartRows(input);
const at = (id: string, plan: string, now: string) =>
	`${id} is at ${plan} in the plan and at ${now} in the approved artboard as it renders now`;
const title = at('e50', '253,20 107x21', '253,22 107x18');
const label = at('e56', '833,15 161x32', '867,22 114x18');
const crop = /^(icons|paints|surfaces|struck)$/;

describe('the plan elements an approved artboard no longer draws where the plan read them', () => {
	const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });

	test('each is named with both of its places, and one the artboard no longer shows has none', () => {
		expect(artboardDrift(real.elements, real.fresh)).toEqual([
			{ id: 'e50', plan: box(253, 20, 107, 21), now: box(253, 22, 107, 18) },
			{ id: 'e56', plan: box(833, 15, 161, 32), now: box(867, 22, 114, 18) },
			{ id: 'e60', plan: box(1001, 15, 109, 32), now: box(1029, 22, 68, 18) },
			{ id: 'e65', plan: box(1117, 15, 147, 32), now: box(1151, 22, 100, 18) },
			{ id: 'e69', plan: box(1271, 15, 137, 32), now: box(1305, 22, 90, 18) }
		]);
		const shown = real.fresh.filter((element) => element.id !== 'e53');
		expect(artboardDrift(real.elements.slice(4, 6), shown)).toEqual([
			{ id: 'e53', plan: box(846, 24, 15, 14) }
		]);
		expect(artboardDrift(real.elements.slice(0, 2), real.fresh)).toEqual([]);
	});

	test('a 1px render drift on any side keeps the plan current, while 2px still reports moved', () => {
		const element = { id: 'e196', parent: 'e195', tag: 'div', role: '', label: '', text: '' };
		const plan = [{ ...element, rect: box(100, 200, 471, 305) }];
		expect(artboardDrift(plan, [{ id: 'e196', rect: box(100, 200, 471, 304) }])).toEqual([]);
		expect(artboardDrift(plan, [{ id: 'e196', rect: box(101, 199, 472, 304) }])).toEqual([]);
		expect(artboardDrift(plan, [{ id: 'e196', rect: box(100, 200, 471, 303) }])).toEqual([
			{ id: 'e196', plan: box(100, 200, 471, 305), now: box(100, 200, 471, 303) }
		]);
	});
});

describe('a loose text run of the plan, found again in the artboard', () => {
	const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
	const run = (id: string, text: string, x: number) => ({
		...{ id, parent: 'e201', tag: 'text', role: '', label: '', text },
		rect: box(x, 113, 19, 16)
	});

	test('is the same run under another number: its element and its words find it', () => {
		// Plan run-jx0Bhw (HubScheduledDialog): elements are numbered by their place in the document,
		// but a run of text by the rows listed before it. The plan listed the dialog (t11), the
		// contract stage the whole artboard (t203): 9 runs were called moved and no part could start.
		const plan = [run('t11', 'All', 958)];
		expect(artboardDrift(plan, [run('t203', 'All', 958)])).toEqual([]);
		// Two runs with the same words in one element are taken in order.
		const twice = [run('t11', 'All', 958), run('t12', 'All', 990)];
		expect(artboardDrift(twice, [run('t203', 'All', 958), run('t204', 'All', 990)])).toEqual([]);
		// A run drawn elsewhere, or not drawn, is still told as moved.
		expect(artboardDrift(plan, [run('t203', 'All', 960)])).toEqual([
			{ id: 't11', plan: box(958, 113, 19, 16), now: box(960, 113, 19, 16) }
		]);
		expect(artboardDrift(plan, [run('t203', 'Routines', 958)])).toEqual([
			{ id: 't11', plan: box(958, 113, 19, 16) }
		]);
	});
});

describe('the look facts of the parts when some plan elements moved', () => {
	const moved = real.elements
		.filter((element) => ['e50', 'e56', 'e60', 'e65', 'e69'].includes(element.id))
		.map(({ id, rect }) => ({
			...{ id, plan: rect },
			now: real.fresh.find((seen) => seen.id === id)!.rect
		}));
	const named = <Row extends { part: string }>(rows: { parts: Row[] }, name: string) =>
		rows.parts.find((row) => row.part === name)!;

	test('with every element in place each part has its looks and says nothing is unread', () => {
		const fixed = withLooks(base, input, looks);
		expect(JSON.stringify(fixed)).not.toContain('"unread"');
		const chip = named(fixed, 'Attention chip');
		expect(chip.rows[0].look).toMatchObject({ size: 12, paint: ['--hx-color-primary-tint'] });
		expect(chip.icons).toMatchObject([{ id: 'e53' }]);
		expect(named(fixed, 'Page title').rows[0].look).toMatchObject({ struck: false, lines: 1 });
	});

	test('a moved element loses its own look; its part keeps the rest and names what is unread', () => {
		const fixed = withLooks({ ...base, moved }, input, looks);
		const chips = named(fixed, 'Attention chips');
		// The four labels moved: their rows carry no look, the four icons beside them are kept.
		expect(chips.rows.map((row) => [row.id, row.look])).toEqual(
			['e56', 'e60', 'e65', 'e69'].map((id) => [id, undefined])
		);
		expect(chips.icons).toMatchObject([
			{ id: 'e53', by: 'Laptop overloaded' },
			{ id: 'e58', by: '3 need you' },
			{ id: 'e62', by: '2 reminders due' },
			{ id: 'e67', by: '1 login needed' }
		]);
		expect(chips).toMatchObject({ unread: { ids: ['e56', 'e60', 'e65', 'e69'], why: label } });
		expect(named(fixed, 'Attention chip')).toMatchObject({
			icons: [{ id: 'e53' }],
			unread: { ids: ['e56'], why: label }
		});
		expect(JSON.stringify(chips)).not.toContain('"crop"');
	});

	test('a part whose own crop moved keeps no fact of its crop, and the page counts them all', () => {
		const fixed = withLooks({ ...base, moved }, input, looks);
		const heading = named(fixed, 'Page title');
		expect(heading).toMatchObject({ unread: { ids: ['e50'], crop: true, why: title } });
		expect(Object.keys(heading).filter((key) => crop.test(key))).toEqual([]);
		expect(heading.rows.map((row) => row.look)).toEqual([undefined]);
		expect(named(fixed, page)).toMatchObject({
			unread: { ids: ['e50', 'e56', 'e60', 'e65', 'e69'], why: title }
		});
		// The chip itself moved: its label is not given the colour of a box further out.
		const chip = [{ id: 'e52', plan: real.elements[4].rect }];
		const outer = new Map(looks).set('e51', { ...real.looks.e51, paint: ['--hx-color-surface'] });
		const alone = { ...input, elements: real.elements.slice(0, 7) };
		const row = named(withLooks({ ...buildPartRows(alone), moved: chip }, alone, outer), page)
			.rows[1];
		expect([row.id, row.look?.size, row.look?.paint]).toEqual(['e56', 12, undefined]);
	});
});

describe('the surface background a boxed part inherits from its parent container', () => {
	const box = (x: number, y: number, width: number, height: number) => ({ x, y, width, height });
	const element = (id: string, parent: string, tag: string, text = '') => ({
		...{ id, parent, tag, role: '', label: '', text },
		rect: box(920, 0, 520, 89)
	});

	test('a solid-bordered part root without its own background takes its ancestor surface', () => {
		const elements = [
			element('e190', '', 'section'),
			element('e191', 'e190', 'header'),
			element('e192', 'e191', 'h2', 'Scheduled tasks'),
			element('e193', 'e190', 'button', 'Add rule')
		];
		const dialog = {
			main: [part('Dialog', [])],
			shared: [
				part('Page header', ['Dialog']),
				part('Plain title', ['Dialog']),
				part('Dashed action', ['Dialog'])
			],
			data: [],
			visual: [
				{ name: 'Page header', elementIds: ['e191'] },
				{ name: 'Plain title', elementIds: ['e192'] },
				{ name: 'Dashed action', elementIds: ['e193'] }
			],
			elements
		};
		const line = (style: 'solid' | 'dashed') => ({
			bottom: { width: 1, line: style, colour: 'rgb(210,214,220)' }
		});
		const plain = { struck: false, border: 'none' as const, surface: false };
		const map = new Map<string, ElementLook>([
			['e190', { ...plain, style: { width: 520, height: 960, background: 'rgb(242,245,250)' } }],
			[
				'e191',
				{
					...plain,
					style: { width: 519, height: 88, border: line('solid'), padding: [22, 24, 18, 24] }
				}
			],
			['e192', { ...plain, style: { colour: 'rgb(13,26,38)', fontSize: 18, fontWeight: 650 } }],
			['e193', { ...plain, style: { width: 90, height: 28, border: line('dashed') } }]
		]);
		const fixed = withLooks(buildPartRows(dialog), dialog, map);
		const by = (name: string) => fixed.parts.find((row) => row.part === name)!;
		expect(by('Page header').style?.background).toBe('rgb(242,245,250)');
		expect(by('Plain title').style?.background).toBeUndefined();
		expect(by('Dashed action').style?.background).toBeUndefined();
	});
});
