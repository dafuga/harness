import { execFileSync, spawn } from 'node:child_process';
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { isolatedTransport, readCheckResult } from './shared-check-result.fixture';
import { createTempDirectory } from './support/temporary';

const cli = fileURLToPath(new URL('../scripts/shared-checks.ts', import.meta.url));
const resources = resolve(
	'src/services/execution-runtimes/resource-queue-service/ResourceQueueRepository.ts'
);

function git(repo: string, ...args: string[]) {
	return execFileSync('git', args, { cwd: repo, encoding: 'utf8' }).trim();
}

function write(base: string, rel: string, content: string, executable = false) {
	const target = join(base, rel);
	mkdirSync(resolve(target, '..'), { recursive: true });
	writeFileSync(target, content, 'utf8');
	if (executable) chmodSync(target, 0o755);
}

function batchFixture() {
	const folder = mkdtempSync(join(tmpdir(), 'harness-shared-check-batch-'));
	const repo = join(folder, 'repo');
	// Bun prepends the checkout binaries to PATH before resolving bun x.
	const bin = join(repo, 'node_modules/.bin');
	const vitestLog = join(folder, 'vitest-invocations.log');
	const playwrightLog = join(folder, 'playwright-invocations.log');
	const client = join(folder, 'check-client.ts');
	mkdirSync(repo, { recursive: true });
	git(repo, 'init', '-q', '-b', 'main');
	git(repo, 'config', 'user.name', 'Batch proof');
	git(repo, 'config', 'user.email', 'batch-proof@example.invalid');
	write(folder, '.config/harness/tracker.json', '{"node":"harbor-mbp-2"}');
	write(folder, 'check-client.ts', clientScript());
	writeRunnerShims(bin, vitestLog, playwrightLog);
	writeRepoFiles(repo, client);
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'base');
	const base = git(repo, 'rev-parse', 'HEAD');
	git(repo, 'switch', '-qc', 'pass-all', base);
	write(repo, 'src/shared.js', 'export const value = 2;\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'pass-all');
	const passing = git(repo, 'rev-parse', 'HEAD');
	git(repo, 'switch', '-qc', 'fail-one', base);
	write(repo, 'src/shared.js', 'export const value = 99;\n');
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', 'fail-one');
	const failing = git(repo, 'rev-parse', 'HEAD');
	git(repo, 'switch', '-q', 'main');
	return { folder, repo, bin, vitestLog, playwrightLog, passing, failing };
}

function clientScript() {
	return String.raw`
		import { runSharedChecks } from ${JSON.stringify(cli)};
		import { ResourceQueueRepository } from ${JSON.stringify(resources)};
		const queue = new ResourceQueueRepository(process.env.HARNESS_RESOURCES_HOME);
		const refresh = () => queue.saveSnapshot({
			status: 'available', sampledAt: Date.now(), logicalCores: 8, usableCores: 8,
			cpuUsedPercent: 0, cpuAvailableCores: 8, memoryTotalBytes: 16 * 2 ** 30,
			memoryAvailableBytes: 16 * 2 ** 30, memoryPressure: 'normal'
		});
		refresh();
		const timer = setInterval(refresh, 500);
		try {
			process.exitCode = await runSharedChecks({
				home: process.env.HARNESS_PROOF_CHECK_QUEUE,
				note: async () => {}
			});
		} finally {
			clearInterval(timer);
			queue.close();
		}
	`;
}

function writeRunnerShims(bin: string, vitestLog: string, playwrightLog: string) {
	write(
		bin,
		'vitest',
		`#!/usr/bin/env bun
import { appendFileSync, readFileSync } from 'node:fs';
const args = process.argv.slice(2);
appendFileSync(${JSON.stringify(vitestLog)}, JSON.stringify(args) + '\\n');
const files = args.filter((a) => a.endsWith('.test.ts'));
for (const file of files) {
	const src = readFileSync('src/shared.js', 'utf8');
	if (file.endsWith('a4.test.ts') && src.includes('99')) process.exit(1);
}
`,
		true
	);
	write(
		bin,
		'playwright',
		`#!/usr/bin/env bun
import { appendFileSync } from 'node:fs';
appendFileSync(${JSON.stringify(playwrightLog)}, JSON.stringify(process.argv.slice(2)) + '\\n');
`,
		true
	);
}

function writeRepoFiles(repo: string, client: string) {
	write(
		repo,
		'harness.verify.json',
		JSON.stringify({
			schemaVersion: 1,
			setup: [],
			link: [],
			runners: {
				vitest: 'bun x vitest run {target}',
				playwright: 'bun x playwright test {target}'
			},
			timeouts: { test: 20_000 }
		})
	);
	write(
		repo,
		'package.json',
		JSON.stringify({ scripts: { check: `bun ${JSON.stringify(client)}` } })
	);
	write(repo, 'eslint.config.mjs', 'export default [{}];\n');
	write(
		repo,
		'node_modules/@playwright/test/cli.js',
		`const { mkdirSync, writeFileSync } = require('node:fs');
const cache = process.env.PLAYWRIGHT_BROWSERS_PATH;
mkdirSync(cache, { recursive: true });
writeFileSync(cache + '/chromium', 'ok');`
	);
	write(repo, 'src/shared.js', 'export const value = 1;\n');
	for (let i = 1; i <= 6; i++)
		write(repo, `test/a${i}.test.ts`, `import { value } from '../src/shared.js'; void value;\n`);
	for (let i = 1; i <= 4; i++)
		write(
			repo,
			`tests/e2e/s${i}.spec.ts`,
			`import { value } from '../../src/shared.js'; void value;\n`
		);
}

function runBatchCheck(fx: ReturnType<typeof batchFixture>, commit: string) {
	const child = spawn('bun', ['run', 'check', '--commit', commit, '--exact', '--json'], {
		cwd: fx.repo,
		env: {
			...process.env,
			GITHUB_ACTIONS: undefined,
			HOME: fx.folder,
			HARNESS_PROOF_CHECK_QUEUE: join(fx.folder, 'checks'),
			HARNESS_RESOURCES_HOME: join(fx.folder, 'resources'),
			HARNESS_RESOURCE_LEASE: '',
			HARNESS_TEST_LOAD_AVERAGE: '0,0,0',
			TRACKER_ITEM_ID: '',
			PATH: `${fx.bin}:${resolve('node_modules/.bin')}:${process.env.PATH}`
		},
		stdio: ['ignore', 'pipe', 'pipe']
	});
	return readCheckResult(child, performance.now());
}

test('focused checks batch vitest and playwright files per workspace and bisect failures', async () => {
	const fx = batchFixture();
	try {
		const passed = await runBatchCheck(fx, fx.passing);
		expect(passed.code, JSON.stringify(passed)).toBe(0);
		const vitestCalls = readFileSync(fx.vitestLog, 'utf8').trim().split('\n');
		const playwrightCalls = readFileSync(fx.playwrightLog, 'utf8').trim().split('\n');
		expect(vitestCalls).toHaveLength(1);
		expect(playwrightCalls).toHaveLength(1);
		const ids = passed.result.checks.map((c) => c.id);
		for (let i = 1; i <= 6; i++) expect(ids).toContain(`test/a${i}.test.ts`);
		for (let i = 1; i <= 4; i++) expect(ids).toContain(`tests/e2e/s${i}.spec.ts`);
		const cached = await runBatchCheck(fx, fx.passing);
		expect(cached.code).toBe(0);
		expect(readFileSync(fx.vitestLog, 'utf8').trim().split('\n')).toHaveLength(1);
		expect(readFileSync(fx.playwrightLog, 'utf8').trim().split('\n')).toHaveLength(1);
		const failed = await runBatchCheck(fx, fx.failing);
		expect(failed.code).toBe(1);
		expect(failed.result.detail).toContain('test/a4.test.ts failed');
	} finally {
		rmSync(fx.folder, { recursive: true, force: true });
	}
}, 120_000);

const conflicts = ['expired', 'busy', 'exact-worker', 'exact-pull'];
const invalid = ['replay', 'foreign', 'mismatch', 'lost', 'replace', 'disable', 'cancel'];
test.each(['valid', ...conflicts, ...invalid])(
	'MOCK Git pull under the MB2 queue lease with %s',
	async (mode) => {
		const home = await createTempDirectory('shared-check-transport-');
		try {
			const proof = isolatedTransport(home, mode);
			expect(proof.attempted, 'Git-only transport').toBe(false);
			const success = mode === 'valid' || mode === 'expired';
			const expected = success ? 'passed' : undefined;
			expect(proof.offered, 'single active offer').toBe(
				!mode.startsWith('exact-') && mode !== 'busy'
			);
			expect(proof.pending).toEqual(success || mode === 'cancel' ? [] : ['peer']);
			expect(proof.status).toBe(mode === 'cancel' ? 'cancelled' : expected);
			if (mode === 'lost')
				expect(proof.refs).toMatch(/^refs\/harness\/check-inflight\/v1\/[a-f0-9]{40}$/);
			else
				expect(proof.refs).toBe(
					mode === 'replace' || mode === 'busy' ? 'refs/harness/nuc/v1/offer' : ''
				);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	},
	15000
);
