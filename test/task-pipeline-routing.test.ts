import { execFileSync } from 'node:child_process';
import { rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { selectFromPlacement } from '../src/workflows/agents-providers/task-pipeline/capacityGuard';
import {
	CONTRACT_REVIEWER_RUNG,
	CONTRACT_SPOT_CHECK_EVERY,
	CONTRACT_SPOT_CHECK_RUNG,
	CONTRACT_WRITER_RUNG,
	DEFAULT_WORKER_RUNG,
	ESCALATED_WORKER_RUNG,
	shouldOpusSpotCheck
} from '../src/workflows/agents-providers/task-pipeline/escalationPolicy';
import { createLivePipelineAdapters } from '../src/workflows/agents-providers/task-pipeline/livePipelineAdapters';
import {
	assertMockModeAllowed,
	createMockPipelineAdapters
} from '../src/workflows/agents-providers/task-pipeline/mockPipelineAdapters';
import { runTaskPipeline } from '../src/workflows/agents-providers/task-pipeline/pipelineEngine';
import {
	evaluateQuotaGate,
	parseTrackerQuotaStatus
} from '../src/workflows/agents-providers/task-pipeline/quotaGuard';
import { parseTrackerPoll } from '../src/workflows/agents-providers/task-pipeline/trackerModuleRunner';
import { createTempDirectorySync } from './support/temporary';

const tempDirs: string[] = [];

afterEach(() => {
	while (tempDirs.length > 0) rmSync(tempDirs.pop()!, { recursive: true, force: true });
});

describe('task pipeline routing policy (whwnsb)', () => {
	it('routes contracts to Sonnet writer/reviewer with 1-in-10 Opus spot-check and Haiku workers', () => {
		expect(CONTRACT_WRITER_RUNG.model).toBe('claude-sonnet-5-5');
		expect(CONTRACT_REVIEWER_RUNG.model).toBe('claude-sonnet-5-5');
		expect(CONTRACT_SPOT_CHECK_RUNG.model).toBe('claude-opus-5-5');
		expect(CONTRACT_SPOT_CHECK_EVERY).toBe(10);
		expect(DEFAULT_WORKER_RUNG.model).toBe('claude-haiku-5-5');
		expect(ESCALATED_WORKER_RUNG.model).toBe('claude-sonnet-5-5');
		expect(shouldOpusSpotCheck(0)).toBe(false);
		expect(shouldOpusSpotCheck(9)).toBe(false);
		expect(shouldOpusSpotCheck(10)).toBe(true);
		expect(shouldOpusSpotCheck(20)).toBe(true);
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
		const dir = createTempDirectorySync('harness-pipeline-cap-');
		tempDirs.push(dir);
		const planPath = join(dir, 'contracts.json');
		const dbPath = join(dir, 'pipeline.sqlite');
		writeFileSync(
			planPath,
			JSON.stringify({
				feature: 'cap-test',
				trackerItem: 'ayxv61cbkr',
				contracts: [
					{
						moduleNumber: 1,
						wave: '1',
						unit: 'demo.cap',
						title: 'cap',
						ownerFiles: ['src/cap.ts'],
						testFiles: ['test/cap.test.ts'],
						wantedContract: { responsibility: 'cap' }
					}
				]
			})
		);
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

describe('task pipeline Tracker receipts', () => {
	it('reads a commit receipt and measured duration from an installed Tracker completion', () => {
		const started = Date.parse('2026-11-30T16:00:00Z');
		const runs = [
			{
				state: 'finished',
				outcome: 'done',
				started_at: started,
				ended_at: started + 20_000,
				input_tokens: 321,
				output_tokens: 87
			}
		];
		const notes = [{ at: '2026-11-30T15:59:00Z', text: 'Earlier commit: 7654321' }];
		expect(
			parseTrackerPoll('sample', { status: 'done', runs, notes_log: notes }, started)
		).toMatchObject({ ok: false });
		notes.push({ at: '2026-11-30T16:00:10Z', text: 'Completed module. Commit: `1234567`' });
		expect(
			parseTrackerPoll('sample', { status: 'done', runs, notes_log: notes }, started)
		).toMatchObject({
			ok: true,
			commit: '1234567',
			durationMs: 20_000,
			inputTokens: 321,
			outputTokens: 87
		});
	});
});

describe('task pipeline live adapter boundaries', () => {
	it('uses the worker commit for verification and holds when weekly telemetry is missing', async () => {
		const root = createTempDirectorySync('harness-pipeline-proof-');
		tempDirs.push(root);
		const git = (...args: string[]) =>
			execFileSync('git', args, {
				cwd: root,
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'pipe']
			}).trim();
		git('init', '-b', 'integration');
		git('config', 'user.email', 'pipeline@example.test');
		git('config', 'user.name', 'Pipeline Test');
		writeFileSync(join(root, 'proof.txt'), 'pass\n');
		git('add', 'proof.txt');
		git('commit', '-m', 'integration base');
		git('switch', '-c', 'worker');
		writeFileSync(join(root, 'proof.txt'), 'fail\n');
		git('commit', '-am', 'worker changed result');
		const commit = git('rev-parse', 'HEAD');
		git('switch', 'integration');
		const result = await createLivePipelineAdapters(root, 'tracker').verifyModule(
			{
				id: 'M01',
				moduleNumber: 1,
				wave: '1',
				unit: 'demo.proof',
				title: 'Proof',
				dependsOn: [],
				ownerFiles: ['proof.txt'],
				testFiles: [],
				verificationCommand: 'grep -qx pass proof.txt',
				wantedContract: {}
			},
			{ ok: true, commit, summary: 'Worker submitted commit' },
			new AbortController().signal
		);
		expect(git('branch', '--show-current')).toBe('integration');
		expect(git('worktree', 'list', '--porcelain').match(/^worktree /gm)).toHaveLength(1);
		const quota = parseTrackerQuotaStatus('claude', '{"quota_holds":{"claude":false}}');
		expect({ passed: result.passed, allowed: evaluateQuotaGate(quota).allowed }).toEqual({
			passed: false,
			allowed: false
		});
	});
});
