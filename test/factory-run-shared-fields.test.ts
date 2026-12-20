import { expect, test } from 'vitest';
import { z } from 'zod';
import * as loader from '../src/commands/development-tooling/factory-command/factoryRunLoad';

const key = 'plan-shared output: shared components';
const path = 'packages/hub/src/built/components/shared-primitives/CardFrame.svelte';
const facts = {
	'plan-sections output': [{ id: 'requests' }, { id: 'history' }],
	'shared library index': [
		{ name: 'CardFrame', path, kind: 'component' },
		{ name: 'Heading', path: 'src/Heading.svelte', kind: 'component' }
	]
};
const row = {
	name: 'CardFrame',
	componentName: 'CardFrame',
	sharedLibraryPath: path,
	path,
	content: 'Group requests by status',
	sharedDependencies: [],
	usedInSections: ['requests'],
	test: null,
	rows: null,
	hash: null
};
function contract() {
	const step = loader
		.readRunSpec(process.cwd(), 'UIPlanFactory')
		.steps.find((s) => s.id === 'plan-shared')!;
	const sample = { [key]: [{ name: 'SampleAvatar', usedInSections: ['header'] }] };
	const shape = loader.modelShape('UIPlanFactory', step, sample);
	return { ...loader.stepFields(step.outputs!, 'gpt-6-luna', shape, facts), shape };
}

test('projects a closed, nonempty shared component list using the actual index and sections', () => {
	const { schema, hint, shape, restore } = contract();
	const json = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
	expect(json).toMatchObject({
		additionalProperties: false,
		properties: {
			[key]: {
				minItems: 1,
				items: { additionalProperties: false, required: expect.arrayContaining(Object.keys(row)) }
			}
		}
	});
	expect(JSON.stringify(json)).toContain('CardFrame');
	expect(JSON.stringify(json)).toContain('requests');
	expect(loader.shapeHint(shape)).not.toContain('SampleAvatar');
	expect(hint).toContain(key);
	const reply = { [key]: [row] };
	expect(restore(schema.parse(reply))).toEqual(reply);
});

test('rejects empty or stale components, wrong paths and references outside this plan', () => {
	const { schema } = contract();
	for (const values of [
		[],
		'placeholder',
		[row, row],
		[{ ...row, name: 'Unknown' }],
		[{ ...row, componentName: 'Heading' }],
		[{ ...row, content: ' ' }],
		[{ ...row, sharedLibraryPath: 'src/Heading.svelte' }],
		[{ ...row, path: 'src/Heading.svelte' }],
		[{ ...row, usedInSections: [] }],
		[{ ...row, usedInSections: ['header'] }],
		[{ ...row, sharedDependencies: ['Heading'] }],
		[{ ...row, sharedDependencies: ['CardFrame'] }]
	])
		expect(schema.safeParse({ [key]: values }).success).toBe(false);
});

test('keeps build instructions, supplied evidence and exact dependencies', () => {
	const { schema, restore } = contract();
	const heading = {
		...row,
		name: 'Heading',
		componentName: 'Heading',
		path: 'src/Heading.svelte',
		sharedLibraryPath: 'src/Heading.svelte'
	};
	const supplied = {
		...row,
		sharedDependencies: ['Heading'],
		test: 'shows heading',
		rows: ['Header', { text: 'Title' }],
		hash: 'f'.repeat(64)
	};
	const reply = { [key]: [supplied, heading] };
	expect(restore(schema.parse(reply))).toEqual(reply);
});
