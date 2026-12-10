import { describe, expect, it } from 'vitest';
import {
	DEFAULT_AI_MODEL_LADDER,
	FactoryLineRunner,
	createMockLadderCaller,
	formatAiModelLadder,
	resolveAiModelLadder,
	validateFactorySpec
} from '../src/index';
import type {
	FactoryAiLadderRung,
	FactoryAiStep
} from '../src/validators/factory-spec/FactorySpec.types';
import { FakeClock } from './support/factory-line/fakeClock';
import { aiStep, lineSpec } from './support/factory-line/lineSpec';

const LADDER: FactoryAiLadderRung[] = [
	{ model: 'muse-ember-1.1', effort: 'medium', maxBudgetUsd: 0.05 },
	{ model: 'claude-haiku-5-5', effort: 'max', maxBudgetUsd: 0.25 },
	{ model: 'claude-sonnet-5-5', effort: 'medium', maxBudgetUsd: 0.5 }
];

function validSpecWithLadder(modelLadder?: FactoryAiLadderRung[]) {
	return {
		schemaVersion: 1 as const,
		name: 'LadderTest',
		summary: 'Tests model ladder validation.',
		context: { app: 'harness', environment: 'mock' as const, actsFor: 'user', readableData: [] },
		budget: { maxRunUsd: 2, reserveBeforeCallUsd: 0.1 },
		permissions: [],
		steps: [
			{
				id: 'plan',
				kind: 'ai' as const,
				summary: 'Draft plan',
				inputs: ['brief'],
				outputs: ['plan'],
				placement: 'server' as const,
				mock: { mode: 'fixture' as const, refusePaidCalls: true },
				ai: {
					model: 'muse-ember-1.1',
					effort: 'medium' as const,
					fallbackOrder: ['muse-ember-1.1', 'claude-haiku-5-5:max', 'claude-sonnet-5-5:medium'],
					...(modelLadder ? { modelLadder } : {}),
					promptFile: 'prompts/plan.md',
					tools: [],
					spendCap: { perRunUsd: 1, perMinuteUsd: 1 },
					timeoutMs: 10000,
					validationCheck: { name: 'checkPlan', mode: 'code' as const }
				}
			}
		],
		interface: { inputs: [], outputs: [], errors: [] },
		states: {
			initial: 'start',
			terminal: ['done'],
			nodes: [
				{ id: 'start', description: 's' },
				{ id: 'done', description: 'd' }
			],
			transitions: [{ from: 'start', to: 'done', on: 'ok' }]
		},
		flows: [{ name: 'main', steps: ['plan'], description: 'Main flow.' }],
		failures: [],
		data: []
	};
}

describe('AI model ladder schema & helpers', () => {
	it('validates explicit modelLadder with per-rung budget and rejects rung budget above spendCap', () => {
		expect(validateFactorySpec(validSpecWithLadder(LADDER)).valid).toBe(true);
		const overCap = validateFactorySpec(
			validSpecWithLadder([{ model: 'muse-ember-1.1', effort: 'medium', maxBudgetUsd: 2.5 }])
		);
		expect(overCap.valid).toBe(false);
		expect(overCap.issues.some((i) => i.rule === 'ladder-rung-budget')).toBe(true);
	});

	it('resolves and formats the Ember -> Haiku max -> Sonnet med ladder', () => {
		expect(DEFAULT_AI_MODEL_LADDER.map((r) => `${r.model}:${r.effort}`)).toEqual([
			'muse-ember-1.1:medium',
			'claude-haiku-5-5:max',
			'claude-sonnet-5-5:medium'
		]);
		const fromFallback = resolveAiModelLadder({
			model: 'muse-ember-1.1',
			effort: 'medium',
			fallbackOrder: ['muse-ember-1.1', 'claude-haiku-5-5:max', 'claude-sonnet-5-5:medium']
		});
		expect(fromFallback).toEqual(DEFAULT_AI_MODEL_LADDER);
		expect(formatAiModelLadder({ modelLadder: LADDER })).toBe('Ember 1.1 → Haiku max → Sonnet med');
	});
});

it('starts on Ember, climbs to Haiku max on failed check with feedback, and records passing rung', async () => {
	const seen: Array<{ model?: string; effort?: string; feedback?: string }> = [];
	const mockLadder = createMockLadderCaller({
		'muse-ember-1.1': { data: { design: 'broken' }, costUsd: 0 },
		'claude-haiku-5-5:max': { data: { design: 'valid' }, costUsd: 0 }
	});
	const step = aiStep('design', 5000, {
		id: 'design',
		outputs: ['design'],
		fixLoop: { maxRounds: 1, exitCheck: 'validDesign' }
	});
	(step as FactoryAiStep).ai.modelLadder = LADDER;

	const runner = new FactoryLineRunner({
		spec: lineSpec([step]),
		clock: new FakeClock(),
		checks: { validDesign: (out) => (out.design === 'valid' ? true : 'layout overflow') },
		steps: {
			design: async ({ rung, rungIndex, feedback }) => {
				seen.push({ model: rung?.model, effort: rung?.effort, feedback });
				const reply = await mockLadder.call({
					rung: rung!,
					rungIndex: rungIndex ?? 0,
					prompt: feedback ?? 'draw'
				});
				return { output: reply.data as Record<string, unknown>, costUsd: reply.costUsd };
			}
		}
	});

	const result = await runner.start({ runId: 'climb-1' }).result;
	expect(result.status).toBe('passed');
	expect(mockLadder.paidCalls()).toBe(0);
	expect(seen).toEqual([
		{ model: 'muse-ember-1.1', effort: 'medium', feedback: undefined },
		{ model: 'claude-haiku-5-5', effort: 'max', feedback: 'layout overflow' }
	]);
	expect(result.receipts[0]).toMatchObject({
		result: 'passed',
		passedRung: { model: 'claude-haiku-5-5', effort: 'max', maxBudgetUsd: 0.25 },
		passedRungIndex: 1
	});
	expect(result.receipts[0].rungHistory).toEqual([
		expect.objectContaining({ rungIndex: 0, model: 'muse-ember-1.1', status: 'failed' }),
		expect.objectContaining({ rungIndex: 1, model: 'claude-haiku-5-5', status: 'passed' })
	]);
});

it('climbs to the next rung when a rung exceeds its per-rung maxBudgetUsd', async () => {
	const step = aiStep('build', 5000, { id: 'build', outputs: ['code'] });
	(step as FactoryAiStep).ai.modelLadder = LADDER;
	const runner = new FactoryLineRunner({
		spec: lineSpec([step], { maxRunUsd: 2, reserveUsd: 0.2 }),
		clock: new FakeClock(),
		steps: {
			build: ({ rungIndex }) =>
				rungIndex === 0
					? { output: { code: 'too-expensive' }, costUsd: 0.09 }
					: { output: { code: 'ok' }, costUsd: 0.04 }
		}
	});
	const result = await runner.start({ runId: 'rung-budget' }).result;
	expect(result.status).toBe('passed');
	expect(result.data.code).toBe('ok');
	expect(result.receipts[0].passedRung?.model).toBe('claude-haiku-5-5');
	expect(result.receipts[0].rungHistory?.[0]).toMatchObject({
		model: 'muse-ember-1.1',
		status: 'failed'
	});
});
