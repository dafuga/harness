import { expect, test } from 'vitest';
import {
	cropFields,
	cropsKey,
	selectionKey
} from '../src/commands/development-tooling/factory-command/factoryRunCropFields';

function measured(selector: string, ...[x, y, width, height]: [number, number, number, number]) {
	return { selector, x, y, width, height };
}

// #1789. Native saved row rectangles and approved design measurements.
// The receipt retained the pixels but not the selected strings. Use synthetic selector names.
const title = measured('.heading', 264, 160, 230, 88);
const action = measured('.new', 1257, 193, 151, 45);
const desktop = [
	title,
	action,
	measured('.work', 1083, 199, 65, 44),
	measured('.personal', 1150, 199, 90, 44),
	...[264, 555, 846, 1137].map((x, i) => measured('.card' + i, x, 284, 271, 271))
];
const tablet = [
	measured('.new', 558, 184, 150, 44),
	measured('.work', 137, 189, 65, 44),
	measured('.personal', 204, 189, 90, 44),
	measured('.card0', 132, 262, 280, 280),
	measured('.card1', 428, 262, 280, 280),
	measured('.card2', 132, 558, 280, 280),
	measured('.card3', 428, 558, 280, 280)
];

function fields(a: typeof desktop, b: typeof desktop) {
	return cropFields({
		'plan-sections output': [{ id: 'heading' }, { id: 'agenda' }],
		'plan-shared output': [{ name: 'Title' }, { name: 'Action' }],
		'artboard captures': [
			{ id: 'wide', width: 1440, height: 900, domBounds: a },
			{ id: 'narrow', width: 768, height: 1024, domBounds: b }
		]
	}).schema;
}
function proposal(
	agenda: ReturnType<typeof measured>,
	board = 'wide',
	heading = title,
	button = action
) {
	const entries = { heading, agenda, Title: heading, Action: button };
	const selected: Record<string, { artboardId: string; selector: string }> = {};
	const crops: Record<string, Omit<typeof title, 'selector'> & { artboardId: string }> = {};
	for (const [name, { selector, ...bounds }] of Object.entries(entries)) {
		const artboardId = name === 'agenda' ? board : 'wide';
		selected[name] = { selector, artboardId };
		crops[name] = { ...bounds, artboardId };
	}
	return { [selectionKey]: selected, [cropsKey]: crops };
}
const schema = fields(desktop, tablet);
const all = '.work, .personal, .new, .card0, .card1, .card2, .card3';

test('rejects the exact agenda union crossing 55 pixels of a separate heading', () => {
	const clipped = proposal(measured(all, 264, 193, 1144, 362));
	const before = globalThis.structuredClone(clipped);
	expect(schema.safeParse(clipped).error?.issues).toMatchObject([
		{ code: 'custom', params: { diagnostic: 'E_CROP_SECTION_OVERLAP' } }
	]);
	expect(clipped).toEqual(before);
});

test('accepts the complete stacked alternative with all controls, four cards and shared reuse', () => {
	const full = proposal(measured(all, 132, 184, 576, 654), 'narrow');
	expect(schema.parse(full)).toEqual(full);
	const shifted = proposal(measured(all, 132, 185, 576, 653), 'narrow');
	expect(schema.safeParse(shifted).success).toBe(false);
	const wrong = proposal(measured(all, 132, 184, 576, 654));
	expect(schema.safeParse(wrong).success).toBe(false);
});

test('side-by-side sections may touch an edge but not cross or enclose each other', () => {
	const side = measured('aside', 10, 20, 90, 120);
	const button = measured('button', 130, 90, 50, 24);
	for (const left of [100, 99, 10]) {
		const panel = measured('main', left, 20, 240, 120);
		const check = fields([side, panel, button], tablet);
		const input = proposal(panel, 'wide', side, button);
		expect(check.safeParse(input).success).toBe(left === 100);
	}
});

test('checks measured heading edges on the actual board even when the title uses another board', () => {
	const cut = measured('div > h2#label:nth-child(1)', 40, 30, 110, 30);
	const content = measured('article', 10, 45, 300, 120);
	const input = proposal(content, 'narrow');
	const check = (row: typeof cut) => fields(desktop, [content, row]).safeParse(input).success;
	expect(check(cut)).toBe(false);
	expect(check({ ...cut, y: 15 })).toBe(true);
	expect(check({ ...cut, y: 45 })).toBe(true);
	expect(check({ ...cut, x: 310 })).toBe(true);
	expect(check({ ...cut, selector: 'h2 > span.label' })).toBe(true);
});
