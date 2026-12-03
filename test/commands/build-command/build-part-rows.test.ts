import { describe, expect, test } from 'vitest';
import { buildPartRows } from '../../../src/commands/development-tooling/build-command/buildPartRows';
import type { ContractRow } from '../../../src/commands/development-tooling/build-command/buildPartRows.types';
import { realPlanFiles } from './partTesterFixture';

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
		expect(texts('Progress card')).toContain('5 of 12');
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
		expect(texts('Page header')).toEqual(['Groceries', 'Lists /']);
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
