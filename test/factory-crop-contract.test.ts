import { expect, test } from 'vitest';
import { z } from 'zod';
import { stepFields } from '../src/commands/development-tooling/factory-command/factoryRunLoad';

const selected = 'selected DOM elements per main section and shared component';
const crops = 'union bounding box crops';
const keys = ['project-list', 'ProjectBadge'];
const boards = [
	{ id: 'list-wide', width: 900, height: 720 },
	{ id: 'list-small', width: 375, height: 680 }
];
const facts = {
	'plan-sections output': [{ id: keys[0] }],
	'plan-shared output': [{ name: keys[1] }],
	'artboard captures': boards
};
const { schema } = stepFields([selected, crops], 'gpt-6-luna', undefined, facts);
const item = { selector: '.projects', artboardId: 'list-wide' };
const badge = { selector: '.badge', artboardId: 'list-small' };
const box = { artboardId: badge.artboardId, x: 300, y: 600, width: 75, height: 80 };
const selection = { 'project-list': item, ProjectBadge: badge };
const rectangles = { 'project-list': { ...box, artboardId: item.artboardId }, ProjectBadge: box };
const valid = { [selected]: selection, [crops]: rectangles };

test('closes both maps, requires every planned key and restricts both board IDs to captures', () => {
	const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
	for (const name of [selected, crops]) {
		const map = json.properties![name];
		expect(map).toMatchObject({ required: keys, additionalProperties: false });
		if (typeof map === 'boolean') throw new Error('Expected an object schema');
		expect(Object.keys(map.properties!)).toEqual(keys);
		for (const field of Object.values(map.properties!)) {
			expect(field).toMatchObject({
				additionalProperties: false,
				properties: { artboardId: { enum: boards.map((b) => b.id) } }
			});
		}
	}
	expect(schema.parse(valid)).toEqual(valid);
	for (const name of [selected, crops]) {
		const row = valid[name as keyof typeof valid];
		for (const changed of [
			{ ProjectBadge: row.ProjectBadge },
			{ ...row, stale: row.ProjectBadge },
			{ ...row, ProjectBadge: { ...row.ProjectBadge, artboardId: 'unseen' } },
			{ ...row, ProjectBadge: { ...row.ProjectBadge, extra: true } }
		])
			expect(schema.safeParse({ ...valid, [name]: changed }).success).toBe(false);
	}
});

test.each([
	[{ artboardId: 'list-wide' }, 'E_CROP_BOARD_MISMATCH'],
	[{ x: 301 }, 'E_CROP_OUT_OF_BOUNDS'],
	[{ height: 81 }, 'E_CROP_OUT_OF_BOUNDS'],
	[{ x: 0, y: 0, width: 375, height: 680 }, 'E_CROP_FULL_BOARD']
])('rejects %o without repairing the geometry', (change, diagnostic) => {
	const changed = { ...valid, [crops]: { ...rectangles, ProjectBadge: { ...box, ...change } } };
	const parsed = schema.safeParse(changed);
	expect(parsed.error?.issues).toContainEqual(
		expect.objectContaining({ code: 'custom', params: { diagnostic } })
	);
});

test('missing metadata does not invent a board, geometry or a closed empty map', () => {
	const fields = stepFields([selected, crops], 'gpt-6-luna', undefined);
	expect(fields.schema.parse(valid)).toEqual(valid);
	expect(fields.schema.safeParse({ [selected]: {}, [crops]: {} }).success).toBe(false);
	const changed = { ...valid, [selected]: { 'project-list': item, Other: badge } };
	expect(fields.schema.safeParse(changed).success).toBe(false);
	const unknown = stepFields([selected, crops], 'gpt-6-luna', undefined, {
		...facts,
		'artboard captures': []
	});
	expect(unknown.schema.parse(valid)).toEqual(valid);
});
