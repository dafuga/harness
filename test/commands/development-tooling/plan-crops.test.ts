import { expect, test } from 'vitest';

const selected = 'selected DOM elements per main section and shared component';
const crops = 'union bounding box crops';
const labels = [selected, crops];
const cropFacts = {
	'plan-sections output': [{ id: 'needs-you', title: 'Needs you', content: 'Requests' }],
	'plan-shared output': [{ name: 'WorkSwitch' }],
	'artboard captures': [
		{ id: 'hub-tablet', width: 900, height: 1100 },
		{ id: 'hub-phone', width: 390, height: 844 }
	]
};
const chosen = { artboardId: 'hub-tablet', selector: '#inbox-requests' };
const rectangle = { artboardId: 'hub-tablet', x: 54, y: 80, width: 200, height: 64 };
const selection = { 'needs-you': chosen, WorkSwitch: { ...chosen, selector: '.work-switch' } };
const boxes = { 'needs-you': rectangle, WorkSwitch: { ...rectangle, y: 12 } };
const response = { [selected]: selection, [crops]: boxes };

async function cropFields(facts: Record<string, unknown> = cropFacts) {
	const { stepFields, modelShape, shapeHint, readRunSpec } =
		await import('../../../src/commands/development-tooling/factory-command/factoryRunLoad');
	const step = readRunSpec(process.cwd(), 'UIPlanFactory').steps.find(
		(s) => s.id === 'select-and-crop'
	)!;
	const sample = {
		[selected]: { hero: { selector: 'section.hero' } },
		[crops]: { hero: rectangle }
	};
	const example = modelShape('UIPlanFactory', step, sample);
	expect(shapeHint(example)).not.toContain('hero');
	return stepFields(labels, 'gpt-6-luna', example, facts);
}

test('live crop maps follow this plan and survive the subscription JSON schema', async () => {
	const { z } = await import('zod');
	const { schema, restore } = await cropFields();
	expect(restore(schema.parse(response))).toEqual(response);
	const spec = JSON.stringify(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }));
	expect(spec).not.toContain('hero');
	expect(spec).toContain('needs-you');
	expect(spec).toContain('WorkSwitch');
});

test('rejects missing, stale or mismatched selections and invalid artboard rectangles', async () => {
	const { schema } = await cropFields();
	for (const box of [
		{ ...rectangle, artboardId: 'hub-phone' },
		{ ...rectangle, artboardId: 'unknown' },
		{ ...rectangle, x: -1 },
		{ ...rectangle, y: 1.5 },
		{ ...rectangle, width: 0 },
		{ ...rectangle, x: 890 },
		{ ...rectangle, x: 0, y: 0, width: 900, height: 1100 }
	])
		expect(schema.safeParse({ ...response, [crops]: { ...boxes, 'needs-you': box } }).success).toBe(
			false
		);
	for (const invalid of [
		{ ...response, [selected]: { ...selection, hero: chosen } },
		{ ...response, [crops]: { 'needs-you': rectangle } },
		{ ...response, [selected]: { ...selection, WorkSwitch: { ...chosen, selector: ' ' } } }
	])
		expect(schema.safeParse(invalid).success).toBe(false);
	await expect(
		cropFields({ ...cropFacts, 'plan-shared output': [{ name: 'NEEDS-YOU' }] })
	).rejects.toThrow(/duplicate/i);
});
