import { describe, expect, test } from 'vitest';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import type { ContractRow } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { slotBrief } from '../../../src/commands/development-tooling/build-command/buildSlotBrief';
import { withPhone } from '../../../src/commands/development-tooling/build-command/designPhone';
import { realPlanFiles } from './partTesterFixture';
import { realPhoneSight } from './realPhoneSight';

const { check, elements, run } = realPlanFiles();
const fixed = buildPartRows({ ...run, visual: check.visual, elements: elements as never });
const rows = (part: string) => fixed.parts.find((row) => row.part === part)!.rows;
const texts = (part: string) =>
	rows(part)
		.filter((row) => row.kind === 'text')
		.map((row) => row.value);
const controls = (part: string) =>
	rows(part)
		.filter((row) => row.kind === 'control')
		.map((row) => `${row.role} ${row.value}`);

describe('part rows of the real HubListDetailPage plan, read by script', () => {
	test('a part holds the visible texts and named controls under its crop root', () => {
		expect(texts('Item row')).toEqual(['Oat milk', 'Family added · 18:36', 'New']);
		expect(controls('Item row')).toEqual(['button Drag to reorder', 'checkbox Oat milk']);
		expect(texts('Settings row')).toEqual([
			'Due',
			'On Reminders and the calendar',
			'Sat 5 Dec, 10:00'
		]);
	});

	test('a frame several parts compose leaves the crop content to the part it was cropped at', () => {
		expect(rows('Card frame')).toEqual([]);
		// The figure and the word a <small> draws after it are one line: '5 of 12 done'.
		expect(texts('Progress card')).toContain('5 of 12 done');
		expect(texts('Progress card')).not.toContain('5 of 12');
		expect(texts('Page title')).toEqual(texts('Page header'));
		expect(texts('Count badge')).toEqual(['7']);
	});

	test('the tick checkbox has a name and no text, so showing the name is the row above it', () => {
		expect(texts('Tick checkbox')).toEqual([]);
		expect(controls('Tick checkbox')).toEqual(['checkbox Oat milk']);
	});

	test('each row carries its design element, its box and the plan data that cites it', () => {
		const name = rows('Item row').find((row) => row.value === 'Oat milk' && row.kind === 'text');
		expect(name).toMatchObject({ id: 'e92', box: { x: 341, y: 270, width: 596, height: 20 } });
		expect(name?.data?.length).toBeGreaterThan(0);
		expect(fixed.parts.find((row) => row.part === 'Item row')?.box).toEqual({
			...{ x: 253, y: 261, width: 738, height: 55 }
		});
	});

	test('a text is one row: not repeated for its text node, and a lone glyph is an icon', () => {
		// The heading holds its breadcrumb link: a person reads both on its line.
		expect(texts('Page header')).toEqual(['Lists / Groceries', 'Lists /']);
		expect(texts('Remove agent button')).toEqual([]);
		expect(controls('Remove agent button')).toEqual(['button Remove Family']);
	});
});

describe('a part whose crop pieces surround another part', () => {
	const part = (name: string) => fixed.parts.find((row) => row.part === name)!;

	test('To do list, cropped at its heading and its list, takes the add field between them as a slot', () => {
		expect(part('To do list').slots).toEqual([
			{
				part: 'Add item entry',
				prop: 'addItemEntry',
				box: { x: 253, y: 201, width: 738, height: 60 }
			}
		]);
	});

	test('a slot line states the box the tester fills it with, its place in the part and its gaps', () => {
		// Run 3x5d04fyws: told no distances, the worker spaced Form field list's slots 20 px apart
		// where the design has 18, and its picture failed.
		const brief = slotBrief({ parts: [] } as never, part('To do list')).join('\n');
		expect(brief).toContain('fills it with a 738x60 px box');
		expect(brief).toContain("at x 0, y 44 of this part's 738x481 px box");
		expect(brief).toContain(
			'13 px under text "7" (e78) and 6 px over button "Drag to reorder" (e84)'
		);
	});

	test('the part that composes both is told to pass one into the other', () => {
		expect(part('HubListDetailPage').passes).toEqual([
			{ into: 'To do list', part: 'Add item entry', prop: 'addItemEntry' }
		]);
	});

	test('pieces around a part it composes itself, or around no part, leave no slot', () => {
		// Settings list (e212+e222) composes the Settings row between them; Completed items
		// (e168+e194) surrounds a list no part is cropped at.
		const placed = (row: (typeof fixed.parts)[number]) =>
			[...(row.slots ?? []), ...(row.passes ?? [])].some((place) => !place.frame);
		const told = fixed.parts.filter(placed).map((row) => row.part);
		expect(told).toEqual(['HubListDetailPage', 'To do list']);
		expect(part('Add item entry')).not.toHaveProperty('slots');
	});

	test('a piece of its crop that is the whole crop of another part is a slot, and not its rows', () => {
		// Run x06160fms0: Form field list was cropped at its three fields (e243 e246 e251), each a
		// part the page composes; the middle one became a slot while its texts stayed list rows.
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

describe('a frame several parts are built on', () => {
	const part = (name: string) => fixed.parts.find((row) => row.part === name)!;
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
		// Page title is cropped at Page header (one user); Section heading has its own crop.
		const frames = fixed.parts.filter((row) => row.slots?.some((slot) => slot.frame));
		expect(frames.map((row) => row.part)).toEqual(['Card frame']);
	});
});

describe('rows that belong to no single crop', () => {
	test('the page, cropped at no element, holds the rows of the sections built into it', () => {
		const page = rows('HubListDetailPage');
		const sections = run.main.slice(1).flatMap((part) => rows(part.name));
		const key = (row: ContractRow) => row.kind + row.id;
		expect(page.map(key)).toEqual([...new Set(sections.map(key))]);
		expect(texts('HubListDetailPage')).not.toContain('Harness Hub');
	});

	test('28 of the 29 data rows cite an element inside a part; the other stays a page row', () => {
		expect(run.data).toHaveLength(29);
		expect(fixed.page.map((row) => row.name)).toEqual(['Completed items']);
	});

	test('a part the crop check does not name has no rows, and nothing is invented for it', () => {
		const none = buildPartRows({ ...run, visual: [], elements: elements as never });
		expect(none.parts.every((part) => part.rows.length === 0 && !part.box)).toBe(true);
		expect(none.page).toHaveLength(29);
	});
});

const phone = { width: 390, height: 844, sight: realPhoneSight };
const sections = run.main.filter((part) => part.name !== run.name);
const shared = withPhone(fixed, [run.name], phone, sections);
const none = { rows: [], absent: undefined, shares: undefined };
const facts = (part: string) => shared.parts.find((row) => row.part === part)!.phone ?? none;
const shown = (part: string) =>
	facts(part).rows.map((row) => `${row.kind === 'text' ? 'text' : row.role} ${row.value}`);

describe('the phone artboard of the real page, shared out to the sections that own its rows', () => {
	test('a section holds the phone rows that show its own desktop rows, word for word', () => {
		// Run 122: only the page had phone rows, so a fault inside a section was refused on the page.
		expect(shown('Page header')).toEqual(['text Groceries']);
		expect(shown('Add item entry')).toEqual([
			...['text Add an item', 'text Add'],
			...['textbox Add an item', 'button Add']
		]);
		expect(shown('To do list')).toEqual([
			...['text Oat milk', 'text Family added · 18:36', 'text New'],
			...['checkbox Oat milk', 'button Drag to reorder']
		]);
		// A share keeps the phone artboard's own ids and boxes: the page reads the same rows.
		expect(facts('Page header')).toMatchObject({ width: 390, height: 844 });
		expect(facts('Page header').rows[0]).toMatchObject({ id: 'p1', box: { x: 56, y: 21 } });
	});

	test("a phone row made of one section's words, or cut from one of its rows, is that section's", () => {
		// '5 of 12 done' is the Progress figures in one line, not the Done heading and its count.
		expect(shown('Progress')).toEqual(['text 5 of 12 done']);
		// 'On Home' is the phone's short form of the Show on Home setting.
		expect(shown('Tracking')).toEqual([
			...['text Sat 5 Dec, 10:00', 'text On Home', 'text Tracking'],
			'button Tracking'
		]);
		// 'Done' is a row of two sections: neither owns it, so only the page is judged on it.
		expect(shown('Completed items')).toEqual(['text 5', 'text Clear done', 'button Clear done']);
	});
});

describe('what the phone artboard leaves out of a section, and what the page keeps', () => {
	test('a section hides the desktop rows the phone leaves out or shows only in another section', () => {
		expect(facts('To do list').absent).toEqual(expect.arrayContaining(['e77', 'e78', 'e131']));
		expect(facts('To do list').absent).not.toContain('e92');
		expect(facts('Completed items').absent).toEqual(['e195']);
		expect(facts('Progress').absent).toEqual(['e199', 'e206']);
		expect(facts('Tracking').absent).not.toContain('e221');
		expect(facts('Tracking').absent).toEqual(expect.arrayContaining(['e211', 'e214', 'e216']));
		// The phone has no agents card: 'Family' is only the start of an item's line in To do.
		expect(shown('Agents that can add')).toEqual([]);
		const agents = rows('Agents that can add').map((row) => row.id);
		expect(facts('Agents that can add').absent).toEqual([...new Set(agents)]);
		expect(shown('Attention alerts')).toEqual([]);
		expect(facts('Attention alerts').absent).toEqual(['e55', 'e59', 'e63']);
	});

	test('the page keeps the whole artboard and names the rows its sections are judged on first', () => {
		const page = facts(run.name);
		expect(page.rows).toHaveLength(22);
		// On the page 'Family' may be seen in an item's line: it is left out of the agents card only.
		expect(page.absent).not.toContain('e231');
		expect(page.shares).toEqual(
			expect.arrayContaining([
				{ part: 'Progress', rows: ['p2'] },
				{ part: 'Tracking', rows: ['p3', 'p4', 'p5'] },
				{ part: 'Completed items', rows: ['p10', 'p11'] }
			])
		);
		expect(page.shares!.map((share) => share.part)).not.toContain('Agents that can add');
		// A component is never judged at the phone size: its section lays it out there.
		expect(shared.parts.find((row) => row.part === 'Tracking card')!.phone).toBeUndefined();
	});
});
