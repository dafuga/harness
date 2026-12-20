import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import {
	evaluateBudgets,
	loadBudgetFile,
	loadPerfBaselines,
	proposeBudgetFile,
	renderBudgetMarkdown,
	writeBudgetReportArtifacts,
	type BudgetFile,
	type PerfBaselineFile
} from '../src/index';

function sampleBudgetFile(): BudgetFile {
	return {
		version: 2,
		status: 'agreed',
		margin: { percent: 15, minMs: 200 },
		byteFloor: 4096,
		optionalEngines: ['ios-simulator', 'macos-electron'],
		budgets: [
			{
				engine: 'chromium',
				profile: 'good-lte',
				step: 'cold-load',
				targetTimeMs: 1000,
				targetBytes: 200_000
			},
			{
				engine: 'chromium',
				profile: 'bad-lte',
				step: 'cold-load',
				targetTimeMs: 2000,
				targetBytes: 200_000,
				knownMiss: { ticket: 'yrbfwx-99', ceilingTimeMs: 2800 }
			},
			{
				engine: 'webkit',
				profile: '3g',
				step: 'cold-load',
				targetTimeMs: 4000,
				targetBytes: 200_000,
				warnOnly: true
			},
			{
				engine: 'firefox',
				profile: 'good-lte',
				step: 'cold-load',
				targetTimeMs: 1200,
				targetBytes: 200_000
			},
			{
				engine: 'ios-simulator',
				profile: 'bad-lte',
				step: 'cold-load',
				targetTimeMs: 2500,
				targetBytes: 250_000
			}
		]
	};
}

function sampleBaselines(): PerfBaselineFile[] {
	return [
		{
			engine: 'chromium',
			steps: [
				{ profile: 'good-lte', step: 'cold-load', medianTimeMs: 950, medianTotalBytes: 180_000 },
				{ profile: 'bad-lte', step: 'cold-load', medianTimeMs: 2600, medianTotalBytes: 190_000 }
			]
		},
		{
			engine: 'webkit',
			steps: [{ profile: '3g', step: 'cold-load', medianTimeMs: 6500, medianTotalBytes: 190_000 }]
		},
		{
			engine: 'firefox',
			steps: [
				{ profile: 'good-lte', step: 'cold-load', medianTimeMs: 1300, medianTotalBytes: 180_000 }
			]
		}
	];
}

test('evaluates pass, warn, known-miss, and skips absent optional engines', () => {
	const report = evaluateBudgets(sampleBudgetFile(), sampleBaselines(), 'fail');
	expect(report.ok).toBe(true);
	expect(report.counts).toEqual({ pass: 1, warn: 2, knownMiss: 1, miss: 0, missing: 0 });
	const byEngine = Object.fromEntries(
		report.rows.map((r) => [`${r.engine}:${r.profile}`, r.status])
	);
	expect(byEngine).toEqual({
		'chromium:good-lte': 'pass',
		'chromium:bad-lte': 'known-miss',
		'webkit:3g': 'warn',
		'firefox:good-lte': 'warn'
	});
});

test('fails in fail mode on miss or missing, passes in warn mode', () => {
	const baselines = sampleBaselines().filter((b) => b.engine !== 'firefox');
	baselines[0].steps[0].medianTimeMs = 2000;

	const failReport = evaluateBudgets(sampleBudgetFile(), baselines, 'fail');
	expect(failReport.ok).toBe(false);
	expect(failReport.counts.miss).toBe(1);
	expect(failReport.counts.missing).toBe(1);

	const warnReport = evaluateBudgets(sampleBudgetFile(), baselines, 'warn');
	expect(warnReport.ok).toBe(true);
	expect(warnReport.counts.miss).toBe(1);
});

test('proposes budget files and writes JSON + Markdown artifacts', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'harness-e2e-budget-'));
	try {
		const proposed = proposeBudgetFile(sampleBaselines());
		expect(proposed.version).toBe(2);
		expect(proposed.budgets.length).toBe(4);
		expect(proposed.budgets.find((b) => b.profile === '3g')?.warnOnly).toBe(true);

		const budgetPath = join(dir, 'network-budgets.json');
		await writeFile(budgetPath, JSON.stringify(proposed, null, 2));
		const loaded = await loadBudgetFile(budgetPath);
		expect(loaded.version).toBe(2);

		const perfDir = join(dir, 'perf');
		await writeBudgetReportArtifacts(perfDir, evaluateBudgets(loaded, sampleBaselines(), 'fail'));
		await writeFile(
			join(perfDir, 'network-perf-baseline-chromium.json'),
			JSON.stringify(sampleBaselines()[0])
		);
		const loadedBaselines = await loadPerfBaselines([perfDir]);
		expect(loadedBaselines.map((b) => b.engine)).toEqual(['chromium']);

		const md = await readFile(join(perfDir, 'budget-report.md'), 'utf8');
		expect(md).toContain('# E2E Network Budget Report (fail)');
		expect(md).toContain('| chromium | good-lte | cold-load |');
		expect(renderBudgetMarkdown(evaluateBudgets(loaded, sampleBaselines(), 'warn'))).toContain(
			'Verdict: **PASS**'
		);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
