import { expect, test } from 'vitest';
import { z } from 'zod';
import {
	modelShape,
	readRunSpec,
	shapeHint,
	stepFields
} from '../../../src/commands/development-tooling/factory-command/factoryRunLoad';

const data = 'infer-data output: non-visual data and behaviour needs';
const fit = 'change-fit classification per part: keep/adapt/new/replace';
const needs = 'Only supplied reading times.\nKeep “unavailable” when absent.';
const facts = { applicationScope: { dataNeeds: needs } };
const sample = { [data]: 'Example sign-in with a password.' };
const spec = readRunSpec(process.cwd(), 'UIPlanFactory');

function plan(
	id: string,
	reply: Record<string, string>,
	context?: Record<string, unknown>,
	model = 'gpt-6-luna'
) {
	const step = spec.steps.find((s) => s.id === id)!;
	const shape = modelShape(spec.name, step, reply);
	const fields = stepFields(step.outputs!, model, shape, context);
	return { ...fields, prompt: shapeHint(shape) + fields.hint };
}

test('projects exact scoped data needs into a closed subscription schema', () => {
	const { schema, restore } = plan('infer-data', sample, facts);
	const wire = z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' });
	expect(wire).toMatchObject({
		type: 'object',
		additionalProperties: false,
		required: [data],
		properties: { [data]: { type: 'string', enum: [needs] } }
	});
	const reply = { [data]: needs };
	expect(restore(schema.parse(reply))).toEqual(reply);
	for (const bad of [
		{},
		{ ...reply, extra: true },
		...[needs + ' ', needs + ' More.', 'Other', null, [needs]].map((v) => ({ [data]: v }))
	]) {
		expect(schema.safeParse(bad).success).toBe(false);
	}
});

test('each call binds its own scope even without a replay sample', () => {
	const next = 'Only the current title.';
	const { schema } = stepFields([data], 'gpt-6.1-terra', undefined, {
		applicationScope: { dataNeeds: next }
	});
	expect(schema.safeParse({ [data]: needs }).success).toBe(false);
	expect(schema.parse({ [data]: next })).toEqual({ [data]: next });
});

test('scoped aliases require the same exact text and restore the public key', () => {
	const { schema, restore, prompt } = plan('infer-data', sample, facts, 'claude-test');
	expect(prompt).toContain(data);
	expect(schema.safeParse({ field0: 'Other' }).success).toBe(false);
	expect(restore(schema.parse({ field0: needs }))).toEqual({ [data]: needs });
});

test('invalid supplied scopes never fall back to free text', () => {
	for (const applicationScope of [null, {}, { dataNeeds: ' ' }, { dataNeeds: 9 }]) {
		expect(() => plan('infer-data', sample, { applicationScope })).toThrow();
	}
});

test('unscoped inference keeps required text without leaking sign-in examples', () => {
	for (const context of [undefined, facts])
		expect(plan('infer-data', sample, context).prompt).toBe('');
	const { schema } = plan('infer-data', sample);
	expect(schema.safeParse({ [data]: 'Different needs' }).success).toBe(true);
	expect(schema.safeParse({ [data]: false }).success).toBe(false);
	expect(schema.safeParse({}).success).toBe(false);
});

test('change fit still requires two strings without website examples', () => {
	const example = { [fit]: 'SiteHeader', 'change-plan': 'Replace LegacyHero' };
	const { schema, prompt } = plan('plan-change-fit', example, facts);
	expect(prompt).toBe('');
	expect(schema.safeParse(example).success).toBe(true);
	for (const key of Object.keys(example)) {
		expect(schema.safeParse({ ...example, [key]: null }).success).toBe(false);
		expect(schema.safeParse({ ...example, [key]: undefined }).success).toBe(false);
	}
});

test('other factories and unrelated outputs retain their sample contracts', () => {
	const reply = { summary: 'Synthetic example' };
	const shape = modelShape('OtherFactory', { id: 'infer-data', outputs: ['summary'] }, reply);
	expect(shapeHint(shape)).toContain(reply.summary);
	const { schema } = stepFields(['summary'], 'test', shape, facts);
	expect(schema.safeParse({ summary: 'Other' }).success).toBe(true);
	expect(schema.safeParse({ summary: 9 }).success).toBe(false);
});
