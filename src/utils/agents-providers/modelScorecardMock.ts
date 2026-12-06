import { collectRunSignals } from './modelRunSignals';
import { buildModelScorecard } from './modelScorecard';
import type { ModelScorecard } from './modelScorecard.types';
import type { TrackerSignalRunInput } from './modelRunSignals.types';

const MIN = 60_000;

interface MockRunSpec {
	id: number;
	itemId: string;
	attempt: number;
	model: string;
	effort: string;
	abArm: string;
	kind: string;
	outcome: string;
	offsetMin: number;
	durationMin: number;
	waitMin: number;
	tokens: [number, number, number];
	costUsd: number;
	firstTryPass?: number;
}

const MOCK_SPECS: readonly MockRunSpec[] = [
	{
		id: 9001,
		itemId: 'mock-h1',
		attempt: 1,
		model: 'gemini-4-hydrogen',
		effort: 'high',
		abArm: 'hydrogen-high',
		kind: 'feature',
		outcome: 'failed',
		offsetMin: 0,
		durationMin: 22,
		waitMin: 2,
		tokens: [240_000, 28_000, 400_000],
		costUsd: 0.65
	},
	{
		id: 9002,
		itemId: 'mock-h1',
		attempt: 2,
		model: 'gemini-4-hydrogen',
		effort: 'high',
		abArm: 'hydrogen-high',
		kind: 'feature',
		outcome: 'done',
		offsetMin: 30,
		durationMin: 22,
		waitMin: 3,
		tokens: [210_000, 22_000, 320_000],
		costUsd: 0.55,
		firstTryPass: 0
	},
	{
		id: 9003,
		itemId: 'mock-n1',
		attempt: 1,
		model: 'gemini-4-neon',
		effort: 'medium',
		abArm: 'neon-medium',
		kind: 'feature',
		outcome: 'done',
		offsetMin: 0,
		durationMin: 18,
		waitMin: 2,
		tokens: [150_000, 19_000, 260_000],
		costUsd: 0.48,
		firstTryPass: 1
	},
	{
		id: 9004,
		itemId: 'mock-e1',
		attempt: 1,
		model: 'gemini-4-hydrogen',
		effort: 'medium',
		abArm: 'hydrogen-medium',
		kind: 'triage',
		outcome: 'done',
		offsetMin: 0,
		durationMin: 7,
		waitMin: 1,
		tokens: [60_000, 6_000, 90_000],
		costUsd: 0.14,
		firstTryPass: 1
	}
];

function toMockRun(spec: MockRunSpec, base: number): TrackerSignalRunInput {
	const queuedAt = base + spec.offsetMin * MIN;
	const startedAt = queuedAt + spec.waitMin * MIN;
	return {
		id: spec.id,
		node: 'mock-host',
		item_id: spec.itemId,
		attempt: spec.attempt,
		rung: spec.model,
		cli: 'gemini',
		model: spec.model,
		effort: spec.effort,
		ab_arm: spec.abArm,
		kind: spec.kind,
		state: 'finished',
		outcome: spec.outcome,
		queued_at: queuedAt,
		started_at: startedAt,
		ended_at: startedAt + spec.durationMin * MIN,
		input_tokens: spec.tokens[0],
		output_tokens: spec.tokens[1],
		cache_read_tokens: spec.tokens[2],
		cache_write_tokens: 0,
		cost_usd: spec.costUsd,
		first_try_pass: spec.firstTryPass
	};
}

/** Deterministic, network-free mock scorecard for CLI `--mock` and Hub Home preview/tests. */
export function mockModelScorecard(now = Date.parse('2026-12-06T11:00:00.000Z')): ModelScorecard {
	const base = now - 6 * 60 * MIN;
	const runs = MOCK_SPECS.map((spec) => toMockRun(spec, base));
	const quotaFit = {
		weights: {
			'gemini-4-hydrogen:medium': 0.9,
			'gemini-4-hydrogen:high': 1.4,
			'gemini-4-neon:medium': 2.2
		},
		intervalsUsed: 8,
		r2: 0.84,
		limitations: ['MOCK fixture data; no live tracker or quota log read.']
	};
	const signals = collectRunSignals({ runs, quotaWeights: quotaFit.weights, now });
	return buildModelScorecard(signals, quotaFit, {
		now,
		mock: true,
		dataSources: ['MOCK fixtures']
	});
}
