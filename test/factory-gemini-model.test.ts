import { test, expect } from 'vitest';
import { z } from 'zod';
import { factoryCommandModel } from '../src/commands/development-tooling/factory-command/registerFactoryRun';
import {
	agyModelName,
	decodeGeminiReply,
	isGeminiModel
} from '../src/commands/development-tooling/factory-command/factoryRunGemini';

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

test('decodeGeminiReply decodes required containers without changing string fields', () => {
	const request = {
		stepId: 'assemble',
		model: 'gemini-4-hydrogen',
		effort: 'medium',
		prompt: '',
		maxBudgetUsd: 0,
		schema: z.strictObject({
			plan: z.strictObject({ count: z.number() }),
			rows: z.array(z.string()),
			label: z.string()
		})
	} as const;
	const reply = (plan: string) =>
		JSON.stringify({ result: JSON.stringify({ plan, rows: '["step"]', label: '123' }) });
	expect(decodeGeminiReply(request, reply('{"count":1}'))).toEqual({
		plan: { count: 1 },
		rows: ['step'],
		label: '123'
	});
	for (const value of ['{', '{"count":"wrong"}', '{"count":1,"extra":true}'])
		expect(() => decodeGeminiReply(request, reply(value))).toThrow(
			'Invalid Gemini factory response'
		);
	expect(() => decodeGeminiReply(request, reply('{"count":"wrong"}'))).toThrow(
		'plan.count: invalid_type'
	);
});

test('routes the exact Helium high subscription ID without adding a second effort', () => {
	const pin = factoryCommandModel({ model: 'gemini-helium-high' });
	expect(pin).toBe('gemini-helium:high');
	const [model, effort] = pin!.split(':');
	expect(isGeminiModel(model)).toBe(true);
	expect(agyModelName(model, effort)).toBe('gemini-helium-high');
	expect(isGeminiModel('gemini-helium-high')).toBe(true);
	expect(() => factoryCommandModel({ model: 'gemini-helium-high:low' })).toThrow();
});
