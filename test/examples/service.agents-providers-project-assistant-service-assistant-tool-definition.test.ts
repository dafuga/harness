import { test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { assistantToolDefinition } from '../../src/services/agents-providers/project-assistant-service/assistantToolDefinition';

const unitId = 'service.agents-providers-project-assistant-service-assistant-tool-definition';
const symbol = 'assistantToolDefinition';

test('Builds an object schema and turns piped types into enums', () => {
	const run = vi.fn();
	const shape = {
		fields: { query: 'string', kind: 'issue|pr' },
		required: ['query'],
		write: true
	};
	const result = assistantToolDefinition('search', 'Find things', shape, run);

	expect(result).toEqual({
		name: 'search',
		description: 'Find things',
		input: {
			type: 'object',
			properties: {
				query: { type: 'string' },
				kind: { type: 'string', enum: ['issue', 'pr'] }
			},
			required: ['query']
		},
		write: true,
		run
	});
	expect(result.run).toBe(run);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'builds-schema-with-enum-fields',
			evidence: 'examples-cases',
			file: 'builds-schema-with-enum-fields.json'
		},
		[
			{
				name: 'a string field and a piped field become a typed property and an enum, with the write flag kept',
				input: { name: 'search', description: 'Find things', shape },
				output: { ...result, run: typeof result.run }
			}
		]
	);
});

test('Defaults to no required fields and a read-only tool', () => {
	const run = vi.fn();
	const result = assistantToolDefinition('noop', 'Does nothing', { fields: {} }, run);

	expect(result.input).toEqual({ type: 'object', properties: {}, required: [] });
	expect(result.write).toBe(false);
	expect(result.run).toBe(run);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'defaults-required-and-write',
			evidence: 'examples-cases',
			file: 'defaults-required-and-write.json'
		},
		[
			{
				name: 'a shape without fields, required or write gives an empty schema and a read-only tool',
				input: { name: 'noop', description: 'Does nothing', shape: { fields: {} } },
				output: { ...result, run: typeof result.run }
			}
		]
	);
});
