import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { parseBudgetCliArgs, parseGateCliArgs, runBudgetCli, runEntrypointCli } from '../src/index';

test('parseGateCliArgs and parseBudgetCliArgs parse defaults and overrides', () => {
	const gateArgs = parseGateCliArgs(['--port', '19000', '--profile', 'bad-lte', '--seed', '42']);
	expect(gateArgs.port).toBe(19000);
	expect(gateArgs.profile).toBe('bad-lte');
	expect(gateArgs.seed).toBe(42);

	const budgetArgs = parseBudgetCliArgs([
		'--budget-file',
		'budgets.json',
		'--perf-dir',
		'/tmp/perf',
		'--mode=fail',
		'--markdown'
	]);
	expect(budgetArgs.budgetFile).toBe('budgets.json');
	expect(budgetArgs.perfDirs).toEqual(['/tmp/perf']);
	expect(budgetArgs.mode).toBe('fail');
	expect(budgetArgs.markdown).toBe(true);
});

test('runBudgetCli evaluates baselines and writes report artifacts', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'harness-e2e-bcli-'));
	try {
		const budgetFile = join(dir, 'budgets.json');
		await writeFile(
			budgetFile,
			JSON.stringify({
				version: 2,
				status: 'agreed',
				margin: { percent: 10, minMs: 100 },
				byteFloor: 4096,
				budgets: [
					{
						engine: 'chromium',
						profile: 'good-lte',
						step: 'load',
						targetTimeMs: 500,
						targetBytes: 50_000
					}
				]
			})
		);
		await writeFile(
			join(dir, 'network-perf-baseline-chromium.json'),
			JSON.stringify({
				engine: 'chromium',
				steps: [{ profile: 'good-lte', step: 'load', medianTimeMs: 420, medianTotalBytes: 40_000 }]
			})
		);
		const code = await runBudgetCli([
			'--budget-file',
			budgetFile,
			'--perf-dir',
			dir,
			'--artifacts-dir',
			dir,
			'--mode=fail'
		]);
		expect(code).toBe(0);
		const report = JSON.parse(await readFile(join(dir, 'budget-report.json'), 'utf8')) as {
			ok: boolean;
		};
		expect(report.ok).toBe(true);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});

test('runEntrypointCli starts gate, runs suite with proxy env, and writes run-summary.json', async () => {
	const dir = await mkdtemp(join(tmpdir(), 'harness-e2e-entry-'));
	try {
		const configPath = join(dir, 'harness.tester.json');
		const artifactsDir = join(dir, 'artifacts');
		await writeFile(
			configPath,
			JSON.stringify({
				version: 1,
				image: 'ghcr.io/dafuga/harness-tester:1.0.0',
				targets: { allowed: { local: 'http://127.0.0.1:3323' } },
				suites: {
					smoke: {
						runtime: 'container',
						command: [
							'sh',
							'-c',
							'test -n "$HTTP_PROXY" && test -n "$HARNESS_E2E_GATE_CONTROL_URL"'
						],
						profile: 'bad-lte',
						target: 'local'
					}
				}
			})
		);
		const code = await runEntrypointCli({
			HARNESS_E2E_CONFIG: configPath,
			HARNESS_E2E_SUITE: 'smoke',
			HEADLESS_RUN_ARTIFACTS: artifactsDir
		});
		expect(code).toBe(0);
		const summary = JSON.parse(await readFile(join(artifactsDir, 'run-summary.json'), 'utf8')) as {
			suite: string;
			profile: string;
			exitCode: number;
		};
		expect(summary.suite).toBe('smoke');
		expect(summary.profile).toBe('bad-lte');
		expect(summary.exitCode).toBe(0);
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
});
