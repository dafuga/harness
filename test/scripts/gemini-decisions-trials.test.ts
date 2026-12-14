import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { readLedgerEntries } from '../../src/services/agents-providers/gemini-decisions-service/geminiDecisionsLedger';
import { parseTrialArgs, runSelectedTrials } from '../../scripts/gemini-decisions-trials';
import {
	EYE_CHECK_REPLAY_CASES,
	runEyeChecksTrial
} from '../../scripts/gemini-decisions-trials/eyeChecksTrial';
import {
	FLAG_TRIAGE_REPLAY_CASES,
	runFlagTriageTrial
} from '../../scripts/gemini-decisions-trials/flagTriageTrial';
import {
	buildCalibrationBuckets,
	computeBinaryMetrics,
	formatTrialReportMarkdown,
	percentile
} from '../../scripts/gemini-decisions-trials/metrics';
import {
	MODEL_PICK_REPLAY_CASES,
	runModelPickTrial
} from '../../scripts/gemini-decisions-trials/modelPickTrial';

const tempDirs: string[] = [];

async function makeTempLogPath(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'gemini-decisions-trials-'));
	tempDirs.push(dir);
	return join(dir, 'gemini-decisions.jsonl');
}

afterEach(async () => {
	vi.restoreAllMocks();
	while (tempDirs.length) {
		const dir = tempDirs.pop();
		if (dir) await rm(dir, { recursive: true, force: true });
	}
});

describe('gemini-decisions-trials metrics', () => {
	it('computes binary metrics, percentiles, and calibration buckets accurately', () => {
		const metrics = computeBinaryMetrics([
			{ expected: true, predicted: true },
			{ expected: false, predicted: false },
			{ expected: false, predicted: true },
			{ expected: true, predicted: false }
		]);
		expect(metrics.accuracy).toBe(0.5);
		expect(metrics.precision).toBe(0.5);
		expect(metrics.recall).toBe(0.5);
		expect(metrics.falsePositiveRate).toBe(0.5);
		expect(metrics.falseNegativeRate).toBe(0.5);
		expect(percentile([10, 20, 30, 40, 50], 50)).toBe(30);
		expect(percentile([10, 20, 30, 40, 50], 95)).toBe(50);

		const buckets = buildCalibrationBuckets([
			{ correct: false, confidence: 0.3 },
			{ correct: true, confidence: 0.9 }
		]);
		expect(buckets[0].count).toBe(1);
		expect(buckets[0].accuracy).toBe(0);
		expect(buckets[2].count).toBe(1);
		expect(buckets[2].accuracy).toBe(1);
	});
});

describe('gemini-decisions-trials mock mode', () => {
	it('runs all three side-by-side trials deterministically with zero network calls', async () => {
		const quotaLogPath = await makeTempLogPath();
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const info = vi.fn();

		const reports = await runSelectedTrials(parseTrialArgs(['--trial', 'all']), {
			environment: 'test',
			quotaLogPath,
			logger: { info, warn: vi.fn() }
		});

		expect(fetchSpy).not.toHaveBeenCalled();
		expect(reports.map((r) => r.trial)).toEqual(['eye-checks', 'model-pick', 'flag-triage']);
		for (const report of reports) {
			expect(report.mock).toBe(true);
			expect(report.decisionsTotalSpendUsd).toBe(0);
			expect(report.totalCases).toBeGreaterThanOrEqual(6);
			expect(formatTrialReportMarkdown(report)).toContain('MOCK (no live API calls)');
		}
		expect(info).toHaveBeenCalledWith('MOCK Gemini Decisions API enabled');

		const ledger = await readLedgerEntries(quotaLogPath);
		const expectedTotal =
			EYE_CHECK_REPLAY_CASES.length +
			MODEL_PICK_REPLAY_CASES.length +
			FLAG_TRIAGE_REPLAY_CASES.length;
		expect(ledger).toHaveLength(expectedTotal);
		expect(ledger.every((entry) => entry.mock === true)).toBe(true);
	});

	it('executes real pickTrackerModel baseline in Trial 2 and exposes safety metrics in Trials 1 and 3', async () => {
		const quotaLogPath = await makeTempLogPath();
		const logger = { info: vi.fn(), warn: vi.fn() };

		const eye = await runEyeChecksTrial({ environment: 'test', quotaLogPath, logger });
		expect(eye.issue).toBe('dafuga/harness#1455');
		expect(eye.extraMetrics.baselineFalsePassRate).toBeGreaterThan(0);

		const pick = await runModelPickTrial({ environment: 'test', quotaLogPath, logger });
		expect(pick.issue).toBe('dafuga/harness#1456');
		expect(pick.baselineAccuracy).toBeGreaterThan(0);
		expect(pick.baselineCostPer100Usd).toBe(0);

		const flag = await runFlagTriageTrial({ environment: 'test', quotaLogPath, logger });
		expect(flag.issue).toBe('dafuga/harness#1457');
		expect(flag.extraMetrics).toHaveProperty('decisionsFalseCosRate');
		expect(flag.extraMetrics).toHaveProperty('baselineFalseDanielRate');
	});
});

describe('gemini-decisions-trials guards and CLI parsing', () => {
	it('refuses mock mode in production and refuses --live without GEMINI_API_KEY', async () => {
		const quotaLogPath = await makeTempLogPath();
		await expect(runEyeChecksTrial({ environment: 'production', quotaLogPath })).rejects.toThrow(
			'cannot be enabled in production'
		);

		const prev = process.env.GEMINI_API_KEY;
		delete process.env.GEMINI_API_KEY;
		try {
			await expect(
				runSelectedTrials(parseTrialArgs(['--live', '--trial', 'flag-triage']), {
					environment: 'test',
					quotaLogPath
				})
			).rejects.toThrow('requires GEMINI_API_KEY');
		} finally {
			if (prev !== undefined) process.env.GEMINI_API_KEY = prev;
		}
	});

	it('rejects unknown --trial values', () => {
		expect(() => parseTrialArgs(['--trial', 'unknown'])).toThrow('Unknown trial');
	});
});
