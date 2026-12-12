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
