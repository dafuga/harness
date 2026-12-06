import { describe, expect, test } from 'vitest';
import { withLooks } from '../../../src/commands/development-tooling/build-command/buildPartLooks';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import { slotBrief } from '../../../src/commands/development-tooling/build-command/buildSlotBrief';
import type { ElementLook } from '../../../src/commands/development-tooling/build-command/part-tester/partLook.types';
import { slotFillHtml } from '../../../src/commands/development-tooling/build-command/part-tester/partSlotFill';
import { realPlanFiles } from './partTesterFixture';

const { check, elements, run } = realPlanFiles();
const fixed = buildPartRows({ ...run, visual: check.visual, elements: elements as never });
const part = (name: string) => fixed.parts.find((row) => row.part === name)!;

describe('a part whose crop pieces surround another part', () => {
	test('To do list, cropped at its heading and its list, takes the add field between them as a slot', () => {
		expect(part('To do list').slots).toEqual([
			{
				part: 'Add item entry',
				prop: 'addItemEntry',
				box: { x: 253, y: 201, width: 738, height: 60 }
			}
		]);
	});

	test('the part that composes both is told to pass one into the other', () => {
		expect(part('HubListDetailPage').passes).toEqual([
			{ into: 'To do list', part: 'Add item entry', prop: 'addItemEntry' }
		]);
	});

	test('pieces around a part it composes itself, or around no part, leave no slot', () => {
		const placed = (row: (typeof fixed.parts)[number]) =>
			[...(row.slots ?? []), ...(row.passes ?? [])].some((place) => !place.frame);
		const told = fixed.parts.filter(placed).map((row) => row.part);
		expect(told).toEqual(['HubListDetailPage', 'To do list']);
		expect(part('Add item entry')).not.toHaveProperty('slots');
	});
});

describe('a piece of a crop that is the whole crop of another part', () => {
	test('becomes a slot and keeps none of its rows', () => {
		const heading = {
			name: 'To do heading',
			description: 'The To do title.',
			usedBy: ['HubListDetailPage'],
			image: 'main-3.png'
		};
		const crops = check.visual.map((row) =>
			row.name === 'To do list' ? { ...row, elementIds: ['e76', 'e79', 'e82'] } : row
		);
		const visual = [...crops, { name: 'To do heading', elementIds: ['e76'] }];
		const input = { ...run, shared: [...run.shared, heading], visual, elements: elements as never };
		const list = buildPartRows(input).parts.find((row) => row.part === 'To do list')!;
		expect((list.slots ?? []).map((slot) => slot.part).sort()).toEqual([
			'Add item entry',
			'To do heading'
		]);
		const shown = list.rows.map((row) => row.value);
		for (const text of ['To do', '7', 'Add an item', 'Add']) expect(shown).not.toContain(text);
		const brief = slotBrief({ parts: [] } as never, list).join('\n');
		expect(brief).toContain('draws Add item entry inside this part, below the To do heading slot');
	});
});

describe('looks on a host cropped at slot pieces', () => {
	test("a host cropped at other parts' whole crops takes none of their marks", () => {
		const box = { x: 0, y: 0, width: 200, height: 30 };
		const el = (id: string, parent: string, tag: string, text = '') => ({
			...{ id, parent, tag, role: '', label: '', text },
			rect: box
		});
		const info = (name: string, usedBy: string[]) => ({
			...{ name, description: name, usedBy, image: null }
		});
		const hostPlan = {
			main: [info('Page', []), info('Host', ['Page'])],
			shared: [info('First', ['Page']), info('Second', ['Page'])],
			data: [],
			visual: [
				{ name: 'Host', elementIds: ['e2', 'e3'] },
				{ name: 'First', elementIds: ['e2'] },
				{ name: 'Second', elementIds: ['e3'] }
			],
			elements: [
				el('e1', '', 'div'),
				el('e2', 'e1', 'div', 'First'),
				el('e3', 'e1', 'div'),
				el('e4', 'e3', 'span', '·')
			]
		};
		const mark = { colour: 'rgb(91,102,115)', fontSize: 13, fontWeight: 400 };
		const map = new Map<string, ElementLook>([
			['e4', { struck: false, border: 'none', surface: false, style: mark }]
		]);
		const looked = withLooks(buildPartRows(hostPlan), hostPlan, map);
		expect(looked.parts.find((p) => p.part === 'Host')?.marks).toBeUndefined();
		expect(looked.parts.find((p) => p.part === 'Second')?.marks).toMatchObject([{ value: '·' }]);
	});
});

describe('slot brief measurements and slot fixture fill', () => {
	test('a slot line states the box the tester fills it with, its place in the part and its gaps', () => {
		const brief = slotBrief({ parts: [] } as never, part('To do list')).join('\n');
		expect(brief).toContain('fills it with a 738x60 px box');
		expect(brief).toContain("at x 0, y 44 of this part's 738x481 px box");
		expect(brief).toContain(
			'12 px under text "To do" (e77) and 6 px over button "Drag to reorder" (e84)'
		);
	});

	test('a slot below two side-by-side rows measures its gap from the lowest edge above it', () => {
		const row = (id: string, value: string, y: number, height: number) => ({
			...{ id, kind: 'text' as const, value },
			box: { x: 253, y, width: 80, height }
		});
		const header = {
			part: 'Header card',
			box: { x: 253, y: 150, width: 300, height: 140 },
			rows: [row('e1', 'Heading', 150, 32), row('e2', '3', 156, 18)],
			slots: [{ part: 'Body', prop: 'body', box: { x: 253, y: 194, width: 300, height: 80 } }]
		};
		const brief = slotBrief({ parts: [] } as never, header).join('\n');
		expect(brief).toContain('12 px under text "Heading" (e1)');
	});

	test('an explicit undefined slot prop in example props keeps the slot placeholder', () => {
		const slot = { part: 'Body', prop: 'body', box: { x: 0, y: 0, width: 40, height: 20 } };
		let seen: Record<string, unknown> = {};
		const filled = slotFillHtml(
			[slot],
			(props) => {
				seen = props;
				return { head: '', body: '' };
			},
			(markup) => markup
		);
		filled({ body: undefined });
		expect(seen.body).toEqual(expect.stringContaining('data-part-slot="body"'));
		filled({ body: 'marker' });
		expect(seen.body).toBe('marker');
	});
});

describe('a frame several parts are built on', () => {
	const users = ['Progress card', 'Tracking card', 'Agents card'];

	test('Card frame, cropped at the whole Progress card, leaves its whole box open as children', () => {
		expect(part('Card frame').slots).toEqual([
			{ part: users.join(', '), prop: 'children', box: part('Progress card').box, frame: true }
		]);
		expect(part('Card frame').box).toEqual(part('Progress card').box);
		expect(part('Card frame')).not.toHaveProperty('passes');
	});

	test('each part built on the frame is told to render itself inside it', () => {
		for (const name of users)
			expect(part(name).passes).toEqual([
				{ into: 'Card frame', part: name, prop: 'children', frame: true }
			]);
		expect(part('Progress card')).not.toHaveProperty('slots');
	});

	test('a part cropped at its only user, or shared by parts at other crops, is no frame', () => {
		const frames = fixed.parts.filter((row) => row.slots?.some((slot) => slot.frame));
		expect(frames.map((row) => row.part)).toEqual(['Card frame']);
	});
});
