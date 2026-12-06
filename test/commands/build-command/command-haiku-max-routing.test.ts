import { expect, test, vi } from 'vitest';
import { z } from 'zod';
import { ExpectedCliError } from '../../../src/core/errors';
import { runPartLadder } from '../../../src/commands/development-tooling/build-command/buildPartLadder';
import type {
	LadderPorts,
	LadderStepCall,
	ReadyModule
} from '../../../src/commands/development-tooling/build-command/buildPartLadder.types';
import {
	commandCli,
	commandEffort,
	commandModel,
	commandModelRoute,
	commandModelSpec
} from '../../../src/commands/development-tooling/build-command/commandModelRoute';
import {
	dataStage,
	proposeDesignPlan,
	stageSession
} from '../../../src/commands/development-tooling/build-command/designPlanProposal';
import {
	climb,
	referenceRungs,
	referenceStartRung,
	rungsFrom
} from '../../../src/commands/development-tooling/build-command/designReferenceDrawing';
import type { DrawSession } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing.types';
import { coderOptions } from '../../../src/commands/development-tooling/build-command/liveTaskBuild';
import { planCallLimits } from '../../../src/commands/development-tooling/build-command/planCallDeadline';
import {
	buildEyeModel,
	defaultEyeModel,
	eyeModelChoice
} from '../../../src/commands/development-tooling/build-command/part-tester/partEyeModel';
import { withTempDir } from '../../support/temporary';
import { buildPlanFixture, receiptFixture } from './buildTaskFixture';

const runner = vi.hoisted(() => ({ call: vi.fn() }));
vi.mock(
	'../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall',
	() => ({ structuredDesignCall: runner.call })
);

const pill: ReadyModule = {
	id: 'hub.component.shared-primitives-pill',
	name: 'Pill',
	source: 'packages/hub/src/components/shared-primitives/Pill.svelte',
	import: '@harness/kit/Pill.svelte',
	kit: true,
	purpose: 'Status badge chip',
	inputs: [{ name: 'label', type: 'string', required: true }],
	states: ['default'],
	preview: 'Open',
	facts: ['renders a pill']
};

test('shared route constants resolve to claude-haiku-5-5 at max effort', () => {
	expect(commandModelSpec).toBe('claude-haiku-5-5:max');
	expect(commandModelRoute()).toEqual({
		id: 'haiku',
		cli: commandCli,
		model: commandModel,
		effort: commandEffort
	});
});

test('design drawing and self-check review always resolve to claude-haiku-5-5:max and retry on Haiku max', () =>
	withTempDir('design-haiku-max-', async (root) => {
		expect([...referenceRungs]).toEqual(['haiku']);
		expect(referenceStartRung).toEqual({
			desktop: 'haiku',
			tablet: 'haiku',
			phone: 'haiku',
			review: 'haiku'
		});
		for (const stage of ['desktop', 'tablet', 'phone', 'review'] as const) {
			expect(rungsFrom(undefined, stage)).toEqual(['haiku', 'haiku', 'haiku']);
			expect(rungsFrom('haiku', stage)).toEqual(['haiku', 'haiku', 'haiku']);
			expect(rungsFrom('claude-haiku-5-5:max', stage)).toEqual(['haiku', 'haiku', 'haiku']);
		}
		for (const bad of [
			'sonnet',
			'antigravity-claude-sonnet-5-5',
			'opus',
			'fable',
			'haiku:medium',
			'claude-haiku-5-5:high'
		])
			expect(() => rungsFrom(bad, 'desktop')).toThrow(ExpectedCliError);

		runner.call.mockReset();
		runner.call
			.mockResolvedValueOnce({ model: 'claude-haiku-5-5', costUsd: 0.01, data: { ok: false } })
			.mockResolvedValueOnce({ model: 'claude-haiku-5-5', costUsd: 0.01, data: { ok: true } });

		const session: DrawSession = { cwd: root, run: root, budget: 2, attempts: [] };
		const answer = await climb(
			session,
			{
				stage: 'review',
				prompt: 'Inspect the renders.',
				images: [],
				schema: z.object({ ok: z.boolean() })
			},
			(made) => {
				if (!made.ok) throw new ExpectedCliError('token check failed');
			}
		);
		expect(answer).toEqual({ ok: true });
		expect(runner.call).toHaveBeenCalledTimes(2);
		for (const [, req] of runner.call.mock.calls) {
			expect(req).toMatchObject({ cli: 'claude', model: 'claude-haiku-5-5', effort: 'max' });
		}
		expect(runner.call.mock.calls[1][1].prompt).toContain('token check failed');
		expect(session.attempts.map((a) => `${a.model}:${a.effort}`)).toEqual([
			'claude-haiku-5-5:max',
			'claude-haiku-5-5:max'
		]);
	}));

test('design drawing defaults call timeout to at least 900000 ms and respects HARNESS_DESIGN_CALL_MS', () =>
	withTempDir('design-call-timeout-', async (root) => {
		const previous = process.env.HARNESS_DESIGN_CALL_MS;
		try {
			delete process.env.HARNESS_DESIGN_CALL_MS;
			runner.call.mockReset();
			runner.call.mockResolvedValue({ model: 'claude-haiku-5-5', costUsd: 0.01, data: { ok: true } });

			const step = {
				stage: 'desktop' as const,
				prompt: 'Draw desktop.',
				images: [],
				schema: z.object({ ok: z.boolean() })
			};
			await climb({ cwd: root, run: root, budget: 2, attempts: [] }, step, () => {});
			expect(runner.call).toHaveBeenCalledTimes(1);
			expect(runner.call.mock.calls[0][1].limitMs).toBeGreaterThanOrEqual(900_000);

			process.env.HARNESS_DESIGN_CALL_MS = '1200000';
			await climb({ cwd: root, run: root, budget: 2, attempts: [] }, step, () => {});
			expect(runner.call).toHaveBeenCalledTimes(2);
			expect(runner.call.mock.calls[1][1].limitMs).toBe(1_200_000);

			process.env.HARNESS_DESIGN_CALL_MS = '300000';
			await climb({ cwd: root, run: root, budget: 2, attempts: [] }, step, () => {});
			expect(runner.call).toHaveBeenCalledTimes(3);
			expect(runner.call.mock.calls[2][1].limitMs).toBe(300_000);
		} finally {
			if (previous === undefined) delete process.env.HARNESS_DESIGN_CALL_MS;
			else process.env.HARNESS_DESIGN_CALL_MS = previous;
		}
	}));

test('plan steps always resolve to claude-haiku-5-5:max and retry on Haiku max without escalating', () =>
	withTempDir('plan-haiku-max-', async (root) => {
		runner.call.mockReset();
		const invalid = { data: [{ name: 'Item', description: 'One', usedBy: [] }] };
		const valid = { data: [{ name: 'Item', description: 'One', usedBy: ['List'] }] };
		runner.call
			.mockResolvedValueOnce({ model: 'claude-haiku-5-5', costUsd: 0.01, data: invalid })
			.mockResolvedValueOnce({ model: 'claude-haiku-5-5', costUsd: 0.01, data: valid });

		const session = stageSession({ name: 'Sample', cwd: root, budget: 2 }, root);
		const result = await proposeDesignPlan(
			session,
			{ stage: 'data', rung: 2, schema: dataStage, images: [], prompt: 'List data.' },
			() => {}
		);
		expect(result).toEqual(valid);
		expect(runner.call).toHaveBeenCalledTimes(2);
		for (const [, req] of runner.call.mock.calls) {
			expect(req).toMatchObject({ cli: 'claude', model: 'claude-haiku-5-5', effort: 'max' });
		}
		expect(runner.call.mock.calls[1][1].prompt).toContain(
			'Correct the measured validation failure:'
		);
		expect(session.attempts.map((a) => `${a.model}:${a.effort}`)).toEqual([
			'claude-haiku-5-5:max',
			'claude-haiku-5-5:max'
		]);
	}));

test('plan stage calls default timeout to at least 900000 ms and respect HARNESS_PLAN_CALL_MS', () => {
	expect(planCallLimits({}).deadlineMs).toBeGreaterThanOrEqual(900_000);
	expect(planCallLimits({ HARNESS_PLAN_CALL_MS: '1200000' }).deadlineMs).toBe(1_200_000);
	expect(planCallLimits({ HARNESS_PLAN_CALL_MS: '300000' }).deadlineMs).toBe(300_000);
});

test('build part coder, ladder, and eye reviewer always resolve to claude-haiku-5-5:max', async () => {
	expect(coderOptions({})).toEqual({
		codeModel: 'claude-haiku-5-5',
		intelligence: 'max',
		eyeModel: 'claude-haiku-5-5:max'
	});
	expect(() => coderOptions({ model: 'claude-sonnet-5-5' })).toThrow(ExpectedCliError);
	expect(coderOptions({ intelligence: 'medium' }).intelligence).toBe('max');
	expect(coderOptions({ intelligence: 'high' }).intelligence).toBe('max');
	expect(() => coderOptions({ eyeModel: 'claude-sonnet-5-5:high' })).toThrow(ExpectedCliError);
	expect(() => coderOptions({ eyeModel: 'claude-haiku-5-5:high' })).toThrow(ExpectedCliError);

	expect(defaultEyeModel).toBe('claude-haiku-5-5:max');
	expect(buildEyeModel()).toBe('claude-haiku-5-5:max');
	expect(eyeModelChoice({})).toEqual({ model: 'claude-haiku-5-5', effort: 'max' });
	expect(eyeModelChoice({ disputed: true })).toEqual({ model: 'claude-haiku-5-5', effort: 'max' });
	for (const bad of ['sonnet', 'opus', 'fable', 'claude-haiku-5-5:medium']) {
		expect(() => eyeModelChoice({ model: bad })).toThrow(RangeError);
		expect(() => eyeModelChoice({ disputed: bad })).toThrow(RangeError);
	}

	const receipt = receiptFixture(buildPlanFixture(), { parts: 'Pill' });
	const part = receipt.taskBuild!.parts[0];
	const calls: LadderStepCall[] = [];
	const ports: LadderPorts = {
		computer: 'dcnuc3',
		shortlist: [pill],
		rows: [{ id: 'e9', kind: 'text', value: 'Open', box: { x: 0, y: 0, width: 40, height: 18 } }],
		scriptWire: () => '<Pill label={label} />',
		runStep: async (call) => {
			calls.push(call);
			return { status: 'review', checkpoint: 'chk', costUsd: 0.01, checkPassed: false };
		},
		runTester: async () => ({ passed: false, detail: 'row e9 missing' }),
		reserve: async () => true,
		release: () => undefined,
		record: async (row) => {
			part.stages.push(row);
		}
	};
	expect(await runPartLadder(part, ports)).toBe(false);
	const paidCalls = calls.filter((c) => c.way !== 'script-wire');
	expect(paidCalls.length).toBeGreaterThan(0);
	for (const call of paidCalls) {
		expect(call.model).toBe('claude-haiku-5-5');
		expect(call.intelligence).toBe('max');
	}
});
