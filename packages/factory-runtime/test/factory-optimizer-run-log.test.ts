import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { FactoryLineRunner } from '../src/workflows/factory-line/FactoryLineRunner';
import { FactoryOptimizerError } from '../src/workflows/factory-optimizer/FactoryOptimizerError';
import { FactoryRunLog } from '../src/workflows/factory-optimizer/FactoryRunLog';
import { summarizeFactoryRun } from '../src/workflows/factory-optimizer/summarizeFactoryRun';
import { FakeClock } from './support/factory-line/fakeClock';
import { aiStep, lineSpec } from './support/factory-line/lineSpec';

const meta = { mode: 'mock' as const, commit: 'abc123', recordedAt: '2026-12-08T16:00:00.000Z' };
let root = '';
beforeEach(async () => {
	root = await mkdtemp(join(tmpdir(), 'factory-run-log-'));
});
afterEach(async () => {
	await rm(root, { recursive: true, force: true });
});

function threeStepSpec() {
	return lineSpec([
		{ id: 'read', outputs: ['text'] },
		aiStep('draft', 60_000, { id: 'draft', inputs: ['text'], outputs: ['draft'], after: ['read'] }),
		{ id: 'publish', inputs: ['draft'], outputs: ['url'], after: ['draft'] }
	]);
}

it('summarizes each step of a mock run: model, status, attempts, cost and time', async () => {
	const spec = threeStepSpec();
	const runner = new FactoryLineRunner({
		spec,
		clock: new FakeClock(),
		steps: {
			read: () => ({ output: { text: 'brief' } }),
			draft: () => ({ output: { draft: 'v1' }, costUsd: 0.0123 }),
			publish: () => ({ output: { url: 'u' } })
		}
	});
	const result = await runner.start({ runId: 'run-1' }).result;
	const summary = summarizeFactoryRun(spec, result, meta);
	expect(summary).toMatchObject({
		factory: 'TestLine',
		runId: 'run-1',
		mode: 'mock',
		status: 'passed'
	});
	expect(summary.spentUsd).toBeCloseTo(0.0123);
	expect(summary.steps.map((step) => [step.stepId, step.status, step.attempts])).toEqual([
		['read', 'passed', 1],
		['draft', 'passed', 1],
		['publish', 'passed', 1]
	]);
	expect(summary.steps[1]).toMatchObject({
		kind: 'ai',
		model: 'claude-haiku-5-5',
		effort: 'low',
		costUsd: 0.0123
	});
	expect(summary.steps[0]).not.toHaveProperty('model');
});

it('records a failed step as failed and the steps after it as skipped', async () => {
	const spec = threeStepSpec();
	const runner = new FactoryLineRunner({
		spec,
		clock: new FakeClock(),
		steps: {
			read: () => ({ output: { text: 'brief' } }),
			draft: () => {
				throw new Error('model refused');
			},
			publish: () => ({ output: { url: 'u' } })
		}
	});
	const result = await runner.start({ runId: 'run-2' }).result;
	const statuses = summarizeFactoryRun(spec, result, meta).steps.map((step) => step.status);
	expect(statuses).toEqual(['passed', 'failed', 'skipped']);
});

it('appends one line per run and never rewrites earlier lines', async () => {
	const log = new FactoryRunLog(root, 'DoorLock');
	expect(await log.read()).toEqual([]);
	const first = {
		factory: 'DoorLock',
		runId: 'a',
		...meta,
		status: 'passed' as const,
		spentUsd: 0,
		steps: []
	};
	await log.append(first);
	const before = await readFile(log.path, 'utf8');
	await log.append({ ...first, runId: 'b', status: 'failed' });
	const after = await readFile(log.path, 'utf8');
	expect(after.startsWith(before)).toBe(true);
	expect(log.path).toBe(join(root, 'designs/factories/DoorLock/optimize/runs.jsonl'));
	expect((await log.read()).map((run) => run.runId)).toEqual(['a', 'b']);
});

it('refuses a factory name that could leave the factories folder', () => {
	expect(() => new FactoryRunLog(root, '../escape')).toThrow(FactoryOptimizerError);
});
