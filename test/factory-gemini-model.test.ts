import { test, expect } from 'vitest';
import { z } from 'zod';
import { factoryCommandModel } from '../src/commands/development-tooling/factory-command/registerFactoryRun';
import {
	agyModelName,
	decodeGeminiReply,
	isGeminiModel
} from '../src/commands/development-tooling/factory-command/factoryRunGemini';
import { stepFields } from '../src/commands/development-tooling/factory-command/factoryRunLoad';

test('factoryCommandModel accepts gemini-4-hydrogen and gemini-4-neon with default medium effort', () => {
	expect(factoryCommandModel({ model: 'gemini-4-hydrogen' })).toBe('gemini-4-hydrogen:medium');
	expect(factoryCommandModel({ model: 'gemini-4-hydrogen:high' })).toBe('gemini-4-hydrogen:high');
	expect(factoryCommandModel({ model: 'gemini-4-neon' })).toBe('gemini-4-neon:medium');
	expect(isGeminiModel('gemini-4-hydrogen')).toBe(true);
	expect(isGeminiModel('gpt-6-luna')).toBe(false);
	expect(agyModelName('gemini-4-hydrogen', 'medium')).toBe('gemini-4-hydrogen-medium');
});

test('decodeGeminiReply extracts fenced JSON from agy output and coerces short keys to schema keys', () => {
	const schema = z.strictObject({
		'selected DOM elements': z.record(z.string(), z.unknown()),
		'union crops': z.record(z.string(), z.unknown())
	});
	const agyJson = JSON.stringify({
		result: '```json\n{"sections":{"header":["#nav"]}}\n```'
	});
	const decoded = decodeGeminiReply(
		{
			stepId: 'select-and-crop',
			model: 'gemini-4-hydrogen',
			effort: 'medium',
			prompt: '',
			schema,
			maxBudgetUsd: 1
		},
		agyJson
	);
	expect(decoded).toEqual({
		'selected DOM elements': { sections: { header: ['#nav'] } },
		'union crops': { sections: { header: ['#nav'] } }
	});
});

// Regression (fmpprv design2, all 7 factories): a code step legitimately has no
// `ai` object, but the sample step the transport schema derives from was an AI
// step, so Ember/Hydrogen specs with only code steps failed E_MODEL_OUTPUT.
const aiStepSpec = {
	schemaVersion: 1,
	name: 'SampleFactory',
	summary: 'Sample',
	context: { app: 'hub', environment: 'live', actsFor: 'user', readableData: ['callerData'] },
	budget: { maxRunUsd: 2, reserveBeforeCallUsd: 0 },
	permissions: [] as unknown[],
	steps: [
		{
			id: 'ai-step',
			summary: 'AI step',
			kind: 'ai',
			ai: { model: 'claude-sonnet-5-5', effort: 'medium' },
			inputs: ['callerData'],
			outputs: ['result'],
			placement: 'server',
			mock: { mode: 'local-fake' }
		}
	],
	interface: {
		inputs: [{ name: 'callerData', type: 'object', description: 'Request' }],
		outputs: [{ name: 'result', type: 'object', description: 'Result' }],
		errors: [{ code: 'MALFORMED_REQUEST', when: 'Malformed' }]
	},
	states: {
		initial: 'idle',
		terminal: ['completed'],
		nodes: [{ id: 'idle', description: 'Waiting' }],
		transitions: [{ from: 'idle', to: 'completed', on: 'ai-step' }]
	},
	flows: [{ name: 'main', steps: ['ai-step'], description: 'Main flow' }],
	failures: [{ action: 'ai-step', failure: 'failed', handling: 'stop' }],
	data: [{ name: 'result', owner: 'user', fields: ['value'], persistence: 'memory' }]
};
const codeStepSpec = {
	...aiStepSpec,
	name: 'SyncFactory',
	steps: [
		{
			id: 'load-v1',
			summary: 'Morning sync',
			kind: 'code',
			inputs: ['callerData'],
			outputs: ['morningSync'],
			placement: 'client',
			mock: { mode: 'local-fake' }
		}
	]
};

function drawFactoryRequest(model: string) {
	const fields = stepFields(['factory.json'], model, { 'factory.json': aiStepSpec });
	return {
		stepId: 'draw-factory',
		model,
		effort: 'medium',
		prompt: '',
		schema: fields.schema,
		maxBudgetUsd: 1
	};
}

test('decodeGeminiReply accepts a code-only spec (no ai object) under Ember and Hydrogen', () => {
	for (const model of ['muse-ember-1.1', 'gemini-4-hydrogen']) {
		const stdout = JSON.stringify({ result: JSON.stringify({ 'factory.json': codeStepSpec }) });
		expect(decodeGeminiReply(drawFactoryRequest(model), stdout)).toEqual({
			'factory.json': codeStepSpec
		});
	}
});

test('decodeGeminiReply unwraps a stringified factory.json value before schema validation', () => {
	const stdout = JSON.stringify({ 'factory.json': JSON.stringify(codeStepSpec) });
	expect(decodeGeminiReply(drawFactoryRequest('muse-ember-1.1'), stdout)).toEqual({
		'factory.json': codeStepSpec
	});
});

test('decodeGeminiReply still rejects wrong types and missing non-array fields', () => {
	const bad = (spec: unknown) =>
		() =>
			decodeGeminiReply(
				drawFactoryRequest('muse-ember-1.1'),
				JSON.stringify({ 'factory.json': spec })
			);
	expect(bad({ ...codeStepSpec, name: 123 })).toThrow(/E_MODEL_OUTPUT/);
	expect(
		bad({
			...codeStepSpec,
			steps: [{ ...codeStepSpec.steps[0], ai: 'nope' }]
		})
	).toThrow(/E_MODEL_OUTPUT/);
	expect(bad({ ...codeStepSpec, context: { app: 'hub' } })).toThrow(/E_MODEL_OUTPUT/);
});
