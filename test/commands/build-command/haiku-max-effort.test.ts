import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { z } from 'zod';
import { runPartLadder } from '../../../src/commands/development-tooling/build-command/buildPartLadder';
import type {
	LadderPorts,
	LadderStepCall
} from '../../../src/commands/development-tooling/build-command/buildPartLadder.types';
import type { BuildPart } from '../../../src/commands/development-tooling/build-command/buildTask.types';
import { climb } from '../../../src/commands/development-tooling/build-command/designReferenceDrawing';
import { coderOptions } from '../../../src/commands/development-tooling/build-command/liveTaskBuild';
import { runReuseFixturePlan } from '../../support/build-plan-reuse-fixture';
import { withTempRepo } from '../../support/temporary';

function mockLadderPorts(calls: LadderStepCall[]): LadderPorts {
	return {
		computer: 'test-host',
		shortlist: [],
		rows: [],
		crop: 'shared-0.png',
		reserve: async () => true,
		release: () => {},
		runStep: async (call) => {
			calls.push(call);
			return { status: 'review', checkpoint: 'abc', costUsd: 0, model: call.model, checkPassed: true, turns: 1 };
		},
		runTester: async () => ({ passed: true, detail: 'ok' }),
		record: async () => {}
	};
}

const mockPart: BuildPart = {
	name: 'CardFrame',
	component: 'CardFrame',
	description: 'Card frame primitive.',
	target: 'packages/hub/src/components/shared-primitives/CardFrame.svelte',
	test: 'packages/hub/test/components/shared-primitives/card-frame.test.ts',
	task: 't1',
	kind: 'component',
	reused: false,
	uses: [],
	stages: []
};

describe('Haiku command calls always run at max effort (2dczsm)', () => {
	test('plan steps resolve claude-haiku-5-5 at effort max', () =>
		withTempRepo(async ({ root, git }) => {
			const run = await runReuseFixturePlan(root, git, 'new-device-code');
			const result = JSON.parse(run.stdout);
			const haikuSteps: { model: string; effort: string }[] = result.generation.steps.filter(
				(s: { model: string }) => /haiku/i.test(s.model)
			);
			expect(haikuSteps.length).toBeGreaterThan(0);
			for (const step of haikuSteps) expect(step.effort).toBe('max');
		}), 90000);

	test('design drawing calls resolve claude-haiku-5-5 at effort max', async () => {
		const run = await mkdtemp(join(tmpdir(), 'harness-haiku-draw-'));
		try {
			const efforts: string[] = [];
			const session = {
				cwd: run,
				run,
				budget: 5,
				attempts: [],
				call: async (_cwd: string, req: { prompt: string; model?: string; effort?: string }) => {
					if (req.model && /haiku/i.test(req.model) && req.effort) efforts.push(req.effort);
					return { model: req.model ?? 'claude-haiku-5-5', costUsd: 0, data: { ok: true } };
				}
			};
			await climb(
				session,
				{ stage: 'desktop', prompt: 'draw', images: [], schema: z.object({ ok: z.boolean() }) },
				() => {}
			);
			expect(efforts).toEqual(['max']);
		} finally {
			await rm(run, { recursive: true, force: true });
		}
	});

	test('part builds and ladder Haiku calls always use intelligence max (never medium/high)', async () => {
		expect(coderOptions({}).intelligence).toBe('max');
		expect(coderOptions({ model: 'claude-haiku-5-5', intelligence: 'medium' }).intelligence).toBe('max');
		const calls: LadderStepCall[] = [];
		await runPartLadder(mockPart, mockLadderPorts(calls));
		const haikuCalls = calls.filter((c) => /haiku/i.test(c.model));
		expect(haikuCalls.length).toBeGreaterThan(0);
		for (const call of haikuCalls) expect(call.intelligence).toBe('max');
	});
});
