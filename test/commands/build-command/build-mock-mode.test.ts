import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { afterEach, expect, test, vi } from 'vitest';
import { z } from 'zod';
import { structuredDesignCall } from '../../../src/adapters/agents-providers/module-task-runner-adapter/structuredDesignCall';
import {
	dataStage,
	proposeDesignPlan,
	stageSession
} from '../../../src/commands/development-tooling/build-command/designPlanProposal';
import { planReplies } from '../../../src/commands/development-tooling/build-command/planReplay';
import { withTempDir, withTempRepo } from '../../support/temporary';
import { paidCliSpies } from '../../support/paidCliSpies';

afterEach(() => {
	vi.unstubAllEnvs();
	vi.restoreAllMocks();
});

const recording = (prompt: string, model: string, output: unknown) => ({
	inputs: { prompt, images: [] },
	measurement: { stage: 'data', model, costUsd: 0.0123 },
	output,
	validation: 'passed'
});
const valid = { data: [{ name: 'Reminder', description: 'One reminder', usedBy: ['List'] }] };

test('mock mode refuses a paid model call before the provider CLI starts', () =>
	withTempDir('build-mock-guard-', async (root) => {
		const spies = await paidCliSpies(root);
		vi.stubEnv('PATH', spies.path);
		vi.stubEnv('HARNESS_BUILD_MOCK', '1');
		const asked = { model: 'claude-haiku-5-5', effort: 'low', budget: 1, prompt: 'p' };
		const call = { ...asked, schema: z.object({}), signal: new AbortController().signal };
		await expect(structuredDesignCall(root, call)).rejects.toThrow(
			/MOCK mode refused a paid claude call/
		);
		const agyCall = {
			...call,
			cli: 'gemini' as const,
			model: 'antigravity-claude-sonnet-5-5',
			effort: 'high'
		};
		await expect(structuredDesignCall(root, agyCall)).rejects.toThrow(
			/MOCK mode refused a paid agy call/
		);
		expect(await spies.paid()).toBe('');
	}));

test('a MOCK plan step replays its recorded replies, retries included, at no cost', () =>
	withTempDir('build-mock-replay-', async (root) => {
		const spies = await paidCliSpies(root);
		vi.stubEnv('PATH', spies.path);
		vi.stubEnv('HARNESS_BUILD_MOCK', '1');
		vi.stubEnv('HARNESS_MODEL_STATUS_FILE', join(root, 'missing-model-status.md'));
		const replies = join(root, 'recorded');
		const run = join(root, 'run');
		await mkdir(replies);
		await mkdir(run);
		const invalid = { data: [{ name: 'Reminder', description: 'One', usedBy: [] }] };
		const first = recording('List the data.', 'claude-haiku-5-5', invalid);
		const second = recording('recorded with other feedback', 'claude-haiku-5-5', valid);
		await writeFile(join(replies, 'step-data-1.json'), JSON.stringify(first));
		await writeFile(join(replies, 'step-data-2.json'), JSON.stringify(second));
		const logged = vi.spyOn(console, 'error').mockImplementation(() => {});
		const session = stageSession({ name: 'Pilot', cwd: root, budget: 0.01, replies }, run);
		const step = { stage: 'data', schema: dataStage, prompt: 'List the data.', images: [] };
		expect(await proposeDesignPlan(session, step, () => {})).toEqual(valid);
		expect(session.attempts.map((a) => [a.attempt, a.costUsd, a.model])).toEqual([
			[1, 0, 'claude-haiku-5-5'],
			[2, 0, 'claude-haiku-5-5']
		]);
		expect(session.attempts[0].routingRow).toBe('MOCK replay / claude-haiku-5-5');
		const lines = logged.mock.calls.map((c) => String(c[0]));
		expect(lines).toContain(
			'MOCK replay step-data-1 (recorded claude-haiku-5-5, USD 0.0123 not spent); no model called.'
		);
		expect(lines).toContain('MOCK replay step-data-2: its prompt changed since recording.');
		expect(await spies.paid()).toBe('');
	}));

test('a MOCK plan stops at a step the recording never made, still without a model call', () =>
	withTempDir('build-mock-missing-', async (root) => {
		const spies = await paidCliSpies(root);
		vi.stubEnv('PATH', spies.path);
		vi.stubEnv('HARNESS_BUILD_MOCK', '1');
		vi.stubEnv('HARNESS_MODEL_STATUS_FILE', join(root, 'missing-model-status.md'));
		vi.spyOn(console, 'error').mockImplementation(() => {});
		const session = stageSession({ name: 'Pilot', cwd: root, budget: 1, replies: root }, root);
		const step = { stage: 'main', schema: dataStage, prompt: 'p', images: [] };
		await expect(proposeDesignPlan(session, step, () => {})).rejects.toThrow(
			/MOCK plan: no recorded reply .*step-main-1\.json/
		);
		expect(await spies.paid()).toBe('');
	}));

test('a MOCK plan replays the newest committed run of its page, or names how to record one', () =>
	withTempRepo(async ({ root, git }) => {
		vi.spyOn(console, 'error').mockImplementation(() => {});
		await expect(planReplies(root, 'Pilot')).rejects.toThrow(
			/no recorded model replies for Pilot\. Record them with one real run/
		);
		const base = join(root, 'output/build-plans/Pilot');
		for (const [run, when] of [
			['run-old', '2026-12-01T00:00:00Z'],
			['run-new', '2026-12-02T00:00:00Z']
		]) {
			await mkdir(join(base, run), { recursive: true });
			await writeFile(
				join(base, run, 'step-data-1.json'),
				JSON.stringify(recording('p', 'm', valid))
			);
			git('add', '.');
			vi.stubEnv('GIT_COMMITTER_DATE', when);
			git('commit', '-qm', run);
		}
		await mkdir(join(base, 'run-uncommitted'));
		await writeFile(join(base, 'run-uncommitted', 'step-data-1.json'), '{}');
		expect(await planReplies(root, 'Pilot')).toBe(join(base, 'run-new'));
		expect(await planReplies(root, 'Pilot', 'output/build-plans/Pilot/run-old')).toBe(
			join(base, 'run-old')
		);
	}));
