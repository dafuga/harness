import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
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
import {
	assertMockModeAllowed,
	createMockPipelineAdapters
} from '../src/workflows/agents-providers/task-pipeline/mockPipelineAdapters';
import { runTaskPipeline } from '../src/workflows/agents-providers/task-pipeline/pipelineEngine';
import { evaluateQuotaGate } from '../src/workflows/agents-providers/task-pipeline/quotaGuard';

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
		const dir = mkdtempSync(join(tmpdir(), 'harness-pipeline-cap-'));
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
