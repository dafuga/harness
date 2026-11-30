import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { selectFromPlacement } from '../../src/workflows/agents-providers/task-pipeline/capacityGuard';
import {
	assertMockModeAllowed,
	createMockPipelineAdapters
} from '../../src/workflows/agents-providers/task-pipeline/mockPipelineAdapters';
import {
	getPipelineStatus,
	resumeTaskPipeline,
	runTaskPipeline
} from '../../src/workflows/agents-providers/task-pipeline/pipelineEngine';
import { PipelineStore } from '../../src/workflows/agents-providers/task-pipeline/pipelineStore';
import { parsePipelinePlan } from '../../src/workflows/agents-providers/task-pipeline/planLoader';
import { evaluateQuotaGate } from '../../src/workflows/agents-providers/task-pipeline/quotaGuard';

const tempDirs: string[] = [];

function createTempPlan(plan: Record<string, unknown>) {
	const dir = mkdtempSync(join(tmpdir(), 'harness-pipeline-test-'));
	tempDirs.push(dir);
	const planPath = join(dir, 'contracts.json');
	const dbPath = join(dir, 'pipeline.sqlite');
	writeFileSync(planPath, JSON.stringify(plan, null, 2));
	return { dir, planPath, dbPath };
}

function mod(n: number, wave: string, name: string) {
	return {
		moduleNumber: n,
		wave,
		unit: `demo.${name}`,
		title: name,
		ownerFiles: [`src/${name}.ts`],
		testFiles: [`test/${name}.test.ts`],
		wantedContract: { responsibility: name }
	};
}

function samplePlan() {
	return {
		feature: 'demo-lists',
		trackerItem: 'ayxv61cbkr',
		contracts: [
			mod(1, '1', 'domain'),
			mod(2, '2A', 'store'),
			mod(3, '2A', 'client'),
			mod(4, '3', 'shell')
		]
	};
}

afterEach(() => {
	while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe('task pipeline plan loader', () => {
	it('computes topological wave order and rejects cycles or overlapping ownerFiles', () => {
		const plan = parsePipelinePlan(samplePlan());
		expect(plan.topologicalOrder).toEqual(['M01', 'M02', 'M03', 'M04']);
		expect(plan.modules.find((m) => m.id === 'M02')?.dependsOn).toEqual(['M01']);
		expect(plan.modules.find((m) => m.id === 'M04')?.dependsOn).toEqual(['M02', 'M03']);
		expect(() =>
			parsePipelinePlan({
				feature: 'overlap',
				trackerItem: 'x',
				contracts: [
					{
						moduleNumber: 1,
						wave: '1',
						unit: 'u1',
						title: 'A',
						ownerFiles: ['a.ts'],
						wantedContract: {}
					},
					{
						moduleNumber: 2,
						wave: '1',
						unit: 'u2',
						title: 'B',
						ownerFiles: ['a.ts'],
						wantedContract: {}
					}
				]
			})
		).toThrow(/Overlapping ownerFile/);
		expect(() =>
			parsePipelinePlan({
				feature: 'cycle',
				trackerItem: 'x',
				contracts: [
					{
						moduleNumber: 1,
						wave: '1',
						unit: 'u1',
						title: 'A',
						dependsOn: [2],
						wantedContract: {}
					},
					{ moduleNumber: 2, wave: '1', unit: 'u2', title: 'B', dependsOn: [1], wantedContract: {} }
				]
			})
		).toThrow(/cycle/);
	});
});

describe('task pipeline execution and escalation', () => {
	it('executes full DAG with zero coordinator calls, parallel placement, and MOCK logs', async () => {
		const { dir, planPath, dbPath } = createTempPlan(samplePlan());
		const adapters = createMockPipelineAdapters({
			hosts: ['dcnuc3', 'harbor-mbp-2', 'daniel-primary-mbp']
		});
		const summary = await runTaskPipeline(
			dir,
			{ planPath, dbPath, mock: true, maxConcurrency: 3 },
			new AbortController().signal,
			adapters
		);
		expect(summary.run.status).toBe('succeeded');
		expect(summary.coordinatorModelCalls).toBe(0);
		expect(summary.oneShotCalls).toEqual({ triage: 0, integrationReview: 1 });
		expect(summary.modules.every((m) => m.status === 'landed')).toBe(true);
		expect(adapters.landedOrder[0]).toBe('M01');
		expect(adapters.landedOrder[3]).toBe('M04');
		expect(adapters.logs.every((line) => line.startsWith('[MOCK] '))).toBe(true);
		const wave2Hosts = summary.attempts
			.filter((a) => a.moduleId === 'M02' || a.moduleId === 'M03')
			.map((a) => a.host);
		expect(new Set(wave2Hosts).size).toBe(2);
	});

	it('retries once on Haiku, runs one-shot triage after 2 failures, then escalates to Sonnet', async () => {
		const { dir, planPath, dbPath } = createTempPlan(samplePlan());
		const adapters = createMockPipelineAdapters({ failVerification: { M02: 2 } });
		const summary = await runTaskPipeline(
			dir,
			{ planPath, dbPath, mock: true },
			new AbortController().signal,
			adapters
		);
		expect(summary.run.status).toBe('succeeded');
		expect(summary.oneShotCalls.triage).toBe(1);
		const m02Attempts = summary.attempts.filter((a) => a.moduleId === 'M02');
		expect(m02Attempts.map((a) => [a.attemptNumber, a.model, a.status])).toEqual([
			[1, 'claude-haiku-5-5', 'failed'],
			[2, 'claude-haiku-5-5', 'failed'],
			[3, 'claude-sonnet-5-5', 'passed']
		]);
	});
});

describe('task pipeline guards and crash recovery', () => {
	it('holds at 97% weekly quota without counting a failed attempt and resumes cleanly', async () => {
		const { dir, planPath, dbPath } = createTempPlan(samplePlan());
		const held = await runTaskPipeline(
			dir,
			{ planPath, dbPath, mock: true, quotaStopPercent: 97 },
			new AbortController().signal,
			createMockPipelineAdapters({ quotaPercent: 97 })
		);
		expect(held.run.status).toBe('held');
		expect(held.run.holdReason).toMatch(/97% >= 97% stop/);
		expect(held.attempts).toHaveLength(0);

		const resumed = await resumeTaskPipeline(
			dir,
			held.run.id,
			{ dbPath, mock: true, adaptersOverride: createMockPipelineAdapters({ quotaPercent: 40 }) },
			new AbortController().signal
		);
		expect(resumed.run.status).toBe('succeeded');
		expect(resumed.modules.every((m) => m.status === 'landed')).toBe(true);
	});

	it('resumes after crash from SQLite without re-running already-landed modules', async () => {
		const { dir, planPath, dbPath } = createTempPlan(samplePlan());
		await expect(
			runTaskPipeline(
				dir,
				{ planPath, dbPath, mock: true },
				new AbortController().signal,
				createMockPipelineAdapters({ crashAfterLandedModules: 1 })
			)
		).rejects.toThrow('SIMULATED_CRASH_AFTER_LAND');

		const store = new PipelineStore(dbPath);
		const runId = store.listRunIds()[0] ?? '';
		store.close();
		expect(getPipelineStatus(dir, runId, dbPath).modules[0]?.status).toBe('verifying');

		const resumed = await resumeTaskPipeline(
			dir,
			runId,
			{ dbPath, mock: true, adaptersOverride: createMockPipelineAdapters() },
			new AbortController().signal
		);
		expect(resumed.run.status).toBe('succeeded');
		expect(resumed.modules.every((m) => m.status === 'landed')).toBe(true);
	});
});

describe('task pipeline capacity and production mock guards', () => {
	it('holds on capacity wait and forbids mock mode in production', async () => {
		expect(() => assertMockModeAllowed({ NODE_ENV: 'production' })).toThrow(/forbidden/);
		expect(
			evaluateQuotaGate({ provider: 'claude', weeklyUsedPercent: 97, source: 'test' }, 97).allowed
		).toBe(false);
		expect(
			selectFromPlacement(
				{ ranked: [{ node: 'dcnuc3', status: 'ok', fits: true, reasons: ['55 GB free'] }] },
				['dcnuc3']
			).fits
		).toBe(false);
		const { dir, planPath, dbPath } = createTempPlan(samplePlan());
		const held = await runTaskPipeline(
			dir,
			{ planPath, dbPath, mock: true },
			new AbortController().signal,
			createMockPipelineAdapters({ capacityUnavailableCalls: 1 })
		);
		expect(held.run.status).toBe('held');
		expect(held.run.holdReason).toMatch(/capacity wait/);
		expect(held.attempts).toHaveLength(0);
	});
});
