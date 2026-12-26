import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseSpikeArgs, runHubPageSpike } from '../../scripts/gemini-decisions-page-spike';
import { formatHubPageSpikeMarkdown } from '../../scripts/gemini-decisions-page-spike/formatSpikeReport';
import { loadHubPageSpikeCases } from '../../scripts/gemini-decisions-page-spike/hubPageFixtures';

const tempDirs: string[] = [];

async function makeTempLogPath(): Promise<string> {
	const dir = await mkdtemp(join(tmpdir(), 'hub-page-spike-test-'));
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

describe('gemini-decisions-page-spike', () => {
	it('loads 5 known-good and 5 known-bad real Hub page cases with desktop/tablet/phone crops', () => {
		const cases = loadHubPageSpikeCases(process.cwd());
		expect(cases).toHaveLength(10);
		expect(cases.filter((c) => c.label === 'known-good')).toHaveLength(5);
		expect(cases.filter((c) => c.label === 'known-bad')).toHaveLength(5);
		for (const item of cases) {
			expect(item.input.viewports.map((v) => v.viewport)).toEqual(['desktop', 'tablet', 'phone']);
			expect(item.input.contractSummary).toContain('Layout: AppShell');
			for (const shot of item.input.viewports) {
				expect(shot.prototypePngBase64.length).toBeGreaterThan(100);
				expect(shot.builtPngBase64.length).toBeGreaterThan(50);
			}
		}
	});

	it('runs the 10-page Hub spike in mock mode with zero network calls and reports cost per call', async () => {
		const quotaLogPath = await makeTempLogPath();
		const fetchSpy = vi.spyOn(globalThis, 'fetch');
		const info = vi.fn();

		const report = await runHubPageSpike({
			environment: 'test',
			quotaLogPath,
			logger: { info, warn: vi.fn() }
		});

		expect(fetchSpy).not.toHaveBeenCalled();
		expect(info).toHaveBeenCalledWith('MOCK Gemini Decisions API enabled');
		expect(report.mock).toBe(true);
		expect(report.totalCases).toBe(10);
		expect(report.knownGoodCount).toBe(5);
		expect(report.knownBadCount).toBe(5);
		expect(report.actualTotalSpendUsd).toBe(0);
		expect(report.avgInputTokensPerCall).toBeGreaterThan(1500);
		expect(report.estimatedLiveUsdPerCall).toBeGreaterThan(0);
		expect(report.estimatedLiveUsdPerCall).toBeLessThan(0.01);

		const markdown = formatHubPageSpikeMarkdown(report);
		expect(markdown).toContain('MOCK (no live API calls)');
		expect(markdown).toContain('good-home');
		expect(markdown).toContain('bad-vault-blank-render');
	});
});

describe('gemini-decisions-page-spike guards and CLI parsing', () => {
	it('refuses --live without GEMINI_API_KEY and refuses mock mode in production', async () => {
		const quotaLogPath = await makeTempLogPath();
		await expect(runHubPageSpike({ environment: 'production', quotaLogPath })).rejects.toThrow(
			'cannot be enabled in production'
		);

		const prev = process.env.GEMINI_API_KEY;
		delete process.env.GEMINI_API_KEY;
		try {
			await expect(
				runHubPageSpike({ live: true, environment: 'test', quotaLogPath })
			).rejects.toThrow('requires GEMINI_API_KEY');
		} finally {
			if (prev !== undefined) process.env.GEMINI_API_KEY = prev;
		}
	});

	it('parses CLI flags and rejects invalid options', () => {
		expect(parseSpikeArgs([])).toEqual({
			live: false,
			json: false,
			fileIssues: false,
			maxRunUsd: 0.25
		});
		expect(parseSpikeArgs(['--live', '--json', '--file-issues', '--max-usd', '0.5'])).toEqual({
			live: true,
			json: true,
			fileIssues: true,
			maxRunUsd: 0.5
		});
		expect(() => parseSpikeArgs(['--max-usd', '0'])).toThrow('positive number');
		expect(() => parseSpikeArgs(['--bogus'])).toThrow('Unknown option');
	});
});
