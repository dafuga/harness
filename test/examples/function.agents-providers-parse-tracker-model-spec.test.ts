import { test } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	ladderFrom,
	parseTrackerModelSpec,
	solEfforts
} from '../../src/utils/agents-providers/parseTrackerModelSpec';

test('Pins a ladder alias with its default effort', () => {
	const state = 'pins-a-ladder-alias-with-its-default-effort';
	const ladder = ladderFrom();
	const sonnet = parseTrackerModelSpec('Sonnet', ladder);
	const sol = parseTrackerModelSpec('sol-xhigh', ladder);
	expect(ladder.map(({ id }) => id)).toEqual(['haiku', 'sonnet', 'terra', 'sol', 'opus']);
	expect(solEfforts).toEqual(['low', 'medium', 'high', 'xhigh']);
	expect(sonnet).toEqual({
		id: 'sonnet',
		cli: 'claude',
		model: 'claude-sonnet-5-5',
		effort: 'medium',
		price: { input: 2, output: 10, cacheRead: 0.1, cacheWrite: 4 },
		pinned: true
	});
	expect(sol).toMatchObject({ id: 'sol', model: 'gpt-6.2-sol', effort: 'xhigh', pinned: true });
	recordExampleCases(
		{
			unitId: 'function.agents-providers-parse-tracker-model-spec',
			symbol: 'ladderFrom',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: 'default automatic model ladder', input: {}, output: ladder }]
	);
	recordExampleCases(
		{
			unitId: 'function.agents-providers-parse-tracker-model-spec',
			symbol: 'solEfforts',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name: 'supported Sol efforts', input: {}, output: solEfforts }]
	);
	recordExampleCases(
		{
			unitId: 'function.agents-providers-parse-tracker-model-spec',
			symbol: 'parseTrackerModelSpec',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[
			{
				name: 'Sonnet alias uses its default effort',
				input: { spec: 'Sonnet', ladder },
				output: sonnet
			},
			{ name: 'Sol xhigh alias selects xhigh', input: { spec: 'sol-xhigh', ladder }, output: sol }
		]
	);
});

test('Pins a provider model id outside the ladder', () => {
	const state = 'pins-a-provider-model-id-outside-the-ladder';
	const ladder = ladderFrom();
	const codex = parseTrackerModelSpec('gpt-5-codex', ladder);
	const claude = parseTrackerModelSpec('claude-sonnet-4-5:low', ladder);
	expect(codex).toEqual({
		id: 'gpt-5-codex',
		cli: 'codex',
		model: 'gpt-5-codex',
		effort: 'xhigh',
		price: null,
		pinned: true
	});
	expect(claude).toMatchObject({ cli: 'claude', effort: 'low' });
	recordExampleCases(
		{
			unitId: 'function.agents-providers-parse-tracker-model-spec',
			symbol: 'parseTrackerModelSpec',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[
			{
				name: 'Codex provider model uses xhigh by default',
				input: { spec: 'gpt-5-codex', ladder },
				output: codex
			},
			{
				name: 'Claude provider model accepts low effort',
				input: { spec: 'claude-sonnet-4-5:low', ladder },
				output: claude
			}
		]
	);
});

test('Rejects malformed and unknown specs', () => {
	const state = 'rejects-malformed-and-unknown-specs';
	const ladder = ladderFrom();
	const inputs = ['a:b:c', 'sol:max', 'gpt-6.1-sol', 'mistral'];
	const messages = [
		'expected model[:effort]',
		'Sol effort must be low, medium, high, xhigh',
		'use gpt-6.2-sol instead of gpt-6.1-sol'
	];
	const cases = inputs.map((spec, index) => {
		let error: unknown;
		try {
			parseTrackerModelSpec(spec, ladder);
		} catch (caught) {
			error = caught;
		}
		expect(error).toBeInstanceOf(RangeError);
		const message = error instanceof RangeError ? error.message : '';
		if (index < messages.length) expect(message).toBe(messages[index]);
		else expect(message.startsWith('unknown model "mistral"')).toBe(true);
		return {
			name: `rejects ${spec}`,
			input: { spec, ladder },
			error: { name: 'RangeError', message }
		};
	});
	recordExampleCases(
		{
			unitId: 'function.agents-providers-parse-tracker-model-spec',
			symbol: 'parseTrackerModelSpec',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		cases
	);
});
