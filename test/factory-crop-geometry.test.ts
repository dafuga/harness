import { expect, test } from 'vitest';
import { z } from 'zod';
import {
	cropFields,
	selectionKey,
	cropsKey
} from '../src/commands/development-tooling/factory-command/factoryRunCropFields';

const wide = 'wide';
const rect = { x: 30, y: 20, width: 180, height: 35 };
const first = { x: 10, y: 100, width: 50, height: 25 };
const domBounds = [
	{ selector: 'h2', ...rect },
	{ selector: 'p', x: 10, y: 60, width: 50, height: 25 },
	{ selector: 'button:nth-child(1)', ...first },
	{ selector: 'button:nth-child(2)', ...first, x: 85 }
];
const board = { id: wide, width: 320, height: 240, domBounds };
const facts = {
	'plan-sections output': [{ id: 'intro' }],
	'plan-shared output': [{ name: 'Choice' }],
	'artboard captures': [board, { ...board, id: 'small', domBounds: [{ ...domBounds[0], x: 20 }] }]
};
const { schema } = cropFields(facts);
const intro = { selector: 'h2, p', artboardId: wide };
const choice = { selector: 'button:nth-child(1)', artboardId: wide };
const group = { artboardId: wide, x: 10, y: 20, width: 200, height: 65 };
const tile = { artboardId: wide, ...first };
const row = {
	[selectionKey]: { intro, Choice: choice },
	[cropsKey]: { intro: group, Choice: tile }
};

test('accepts only the exact measured section union and one individual shared sample', () => {
	expect(schema.parse(row)).toEqual(row);
	const json = JSON.stringify(z.toJSONSchema(schema, { io: 'input' }));
	expect(json).toContain('one measured instance');
	expect(json).toContain('tight union');
});

test.each([
	['includes following controls', { ...group, height: 105 }],
	['clips title', { ...group, width: 199 }],
	['shifts top', { ...group, y: 21 }],
	['whole viewport', { ...group, x: 0, y: 0, width: 320, height: 240 }]
])('rejects a section box that %s', (_, box) => {
	expect(schema.safeParse({ ...row, [cropsKey]: { ...row[cropsKey], intro: box } }).success).toBe(
		false
	);
});
test.each([
	['button', tile],
	['button:nth-child(2)', tile],
	['button:nth-child(1), button:nth-child(2)', { ...tile, width: 125 }],
	['button:nth-child(1)', { ...tile, artboardId: 'small' }]
])('rejects ambiguous, repeated or wrong-board selector %s', (selector, box) => {
	expect(
		schema.safeParse({
			[selectionKey]: { intro, Choice: { selector, artboardId: box.artboardId } },
			[cropsKey]: { intro: group, Choice: box }
		}).success
	).toBe(false);
});
test('refuses partial, empty and ambiguous measurement sets', () => {
	for (const captures of [
		[board, { id: 'other' }],
		[board, board],
		[{ ...board, domBounds: [] }],
		[{ ...board, domBounds: [...domBounds, domBounds[0]] }]
	])
		expect(() => cropFields({ ...facts, 'artboard captures': captures })).toThrow();
});

// #1775. Desktop measurements with synthetic names. The heading and section overlap.
const heading = { x: 264, y: 160, width: 1144, height: 88 };
const header = { ...heading, height: 166 };
const grid = { ...heading, y: 365, height: 272 };
const cards = [264, 555, 846, 1137].map((x, i) => ({
	selector: '.card-' + i,
	...grid,
	width: 271,
	x
}));
const compound = cropFields({
	'plan-sections output': [{ id: 'header' }, { id: 'grid' }],
	'plan-shared output': [{ name: 'Heading' }],
	'artboard captures': [
		{
			id: wide,
			width: 1440,
			height: 900,
			domBounds: [
				{ selector: 'header', ...header },
				{ selector: '.heading', ...heading },
				{ selector: 'h1', ...heading, height: 53 },
				{ selector: 'p', x: 264, y: 220, width: 560, height: 28 },
				{ selector: '.filter', x: 264, y: 271, width: 168, height: 55 },
				{ selector: 'ul', ...grid },
				...cards
			]
		}
	]
}).schema;

function proposal(selector: string, height = heading.height) {
	return {
		[selectionKey]: {
			header: { selector: 'h1, p, .filter', artboardId: wide },
			grid: { selector: cards.map((c) => c.selector).join(', '), artboardId: wide },
			Heading: { selector, artboardId: wide }
		},
		[cropsKey]: {
			header: { artboardId: wide, ...header },
			grid: { artboardId: wide, ...grid },
			Heading: { artboardId: wide, ...heading, height }
		}
	};
}

test('requires a single shared selector even when its children have identical union bounds', () => {
	const children = proposal('h1, p');
	expect(compound.safeParse(children).error?.issues).toMatchObject([
		{
			path: [selectionKey, 'Heading', 'selector'],
			params: { diagnostic: 'E_CROP_SHARED_SELECTOR_COUNT' }
		}
	]);
	expect(children).toEqual(proposal('h1, p'));
	const exact = proposal('.heading');
	expect(compound.parse(exact)).toEqual(exact);
	for (const bad of [proposal('.heading', 87), proposal('header'), proposal('.unknown')]) {
		const errors = compound.safeParse(bad).error?.issues;
		expect(errors).toHaveLength(1);
		expect(errors?.[0]).not.toHaveProperty('params.diagnostic');
	}
});

test('the wire schema distinguishes a single shared selector from section lists', () => {
	const json = z.toJSONSchema(compound, { io: 'input' });
	expect(json.properties?.[selectionKey]).toMatchObject({
		properties: {
			Heading: { properties: { selector: { description: expect.stringContaining('No commas') } } },
			grid: {
				properties: { selector: { description: expect.stringContaining('comma and space') } }
			}
		}
	});
});
