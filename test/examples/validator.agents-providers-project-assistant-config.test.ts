import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { ProjectAssistantConfigValidator } from '../../src/validators/agents-providers/ProjectAssistantConfigValidator';
import type { UntrustedValue } from '../../src/core/agents-providers/projectAssistant.types';

const unitId = 'validator.agents-providers-project-assistant-config';
const symbol = 'ProjectAssistantConfigValidator.parse';

function baseConfig() {
	return {
		project: 'demo',
		displayName: 'Demo',
		github: {
			owner: 'acme',
			repo: 'app',
			appId: '1',
			installationId: '2',
			stagingBranch: 'dev',
			mainBranch: 'main'
		},
		tracker: { agent: 'demo', owner: 'bot' },
		health: { api: 'https://example.test/health' },
		writers: ['U1'],
		answerChannels: ['C1'],
		answerDirectMessages: false
	};
}

/** Runs one parse and returns the outcome as a recordable case: either its output or the thrown error name. */
function parseCase(
	name: string,
	input: unknown
):
	| { name: string; input: unknown; output: unknown; error?: never }
	| { name: string; input: unknown; error: string; output?: never } {
	try {
		const output = new ProjectAssistantConfigValidator().parse(input as UntrustedValue);
		return { name, input, output };
	} catch (error) {
		return { name, input, error: (error as Error).name };
	}
}

test('valid config is returned unchanged', () => {
	const valid = baseConfig();
	const empty = { ...valid, writers: [] };
	expect(new ProjectAssistantConfigValidator().parse(valid)).toEqual(valid);
	expect(new ProjectAssistantConfigValidator().parse(empty)).toEqual(empty);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'valid',
			evidence: 'examples-cases',
			file: 'valid.json'
		},
		[
			parseCase('complete config is returned unchanged', valid),
			parseCase('empty writers list is accepted', empty)
		]
	);
});

test('unknown keys are refused in strict objects', () => {
	const valid = baseConfig();
	const cases = [
		parseCase('extra top-level credential key is refused', { ...valid, token: 'fake' }),
		parseCase('extra github key is refused', {
			...valid,
			github: { ...valid.github, token: 'fake' }
		}),
		parseCase('extra tracker key is refused', {
			...valid,
			tracker: { ...valid.tracker, token: 'fake' }
		})
	];
	expect(cases.map((item) => item.error)).toEqual(['ZodError', 'ZodError', 'ZodError']);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'strict',
			evidence: 'examples-cases',
			file: 'strict.json'
		},
		cases
	);
});

test('health addresses must be HTTPS', () => {
	const valid = baseConfig();
	const cases = [
		parseCase('plain http health address is refused', {
			...valid,
			health: { api: 'http://example.test' }
		}),
		parseCase('non-URL health address is refused', {
			...valid,
			health: { api: 'not a url' }
		}),
		parseCase('HTTPS health address is accepted', valid)
	];
	expect(cases.map((item) => item.error)).toEqual(['ZodError', 'ZodError', undefined]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'https-only',
			evidence: 'examples-cases',
			file: 'https-only.json'
		},
		cases
	);
});

test('identifiers and list limits are enforced', () => {
	const valid = baseConfig();
	const cases = [
		parseCase('uppercase project slug is refused', { ...valid, project: 'Demo' }),
		parseCase('non-numeric appId is refused', {
			...valid,
			github: { ...valid.github, appId: 'abc' }
		}),
		parseCase('channel ID in writers is refused', { ...valid, writers: ['C1'] }),
		parseCase('empty answerChannels is refused', { ...valid, answerChannels: [] }),
		parseCase('direct-message ID in answerChannels is refused', {
			...valid,
			answerChannels: ['D1']
		}),
		parseCase('empty displayName is refused', { ...valid, displayName: '' }),
		parseCase('string answerDirectMessages is refused', {
			...valid,
			answerDirectMessages: 'no'
		}),
		parseCase('W-prefixed writer ID is accepted', { ...valid, writers: ['W2'] }),
		parseCase('G-prefixed answer channel is accepted', { ...valid, answerChannels: ['G2'] })
	];
	expect(cases.map((item) => item.error ?? 'ok')).toEqual([
		'ZodError',
		'ZodError',
		'ZodError',
		'ZodError',
		'ZodError',
		'ZodError',
		'ZodError',
		'ok',
		'ok'
	]);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'ids-and-limits',
			evidence: 'examples-cases',
			file: 'ids-and-limits.json'
		},
		cases
	);
});
