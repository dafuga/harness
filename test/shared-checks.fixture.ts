import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { readCheckResult } from './shared-check-result.fixture';
import type { Fixture, Measurement } from './shared-checks.test.types';

const cli = fileURLToPath(new URL('../scripts/shared-checks.ts', import.meta.url));
const resources = resolve(
	'src/services/execution-runtimes/resource-queue-service/ResourceQueueRepository.ts'
);

export function git(repo: string, ...args: string[]) {
	return execFileSync('git', args, {
		cwd: repo,
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe']
	}).trim();
}

export function write(repo: string, path: string, content: string) {
	const file = join(repo, path);
	mkdirSync(resolve(file, '..'), { recursive: true });
	writeFileSync(file, content);
}

export function commit(repo: string, message: string): string {
	git(repo, 'add', '.');
	git(repo, 'commit', '-qm', message);
	return git(repo, 'rev-parse', 'HEAD');
}

export function fixture({ pauseCombined = false, browser = false } = {}): Fixture {
	const folder = mkdtempSync(join(tmpdir(), 'harness-shared-check-proof-'));
	const repo = join(folder, 'repo');
	const home = join(folder, 'host');
	const notes = join(folder, 'tracker-notes');
	const client = join(folder, 'check-client.ts');
	const started = join(folder, 'combined-started');
	write(folder, 'check-client.ts', checkClientSource(notes));
	write(folder, '.config/harness/tracker.json', '{"node":"harbor-mbp-2"}');
	writeFixtureRepo(repo, client, pauseCombined ? started : undefined, browser);
	if (browser)
		write(
			repo,
			'node_modules/@playwright/test/cli.js',
			`
		const { mkdirSync, writeFileSync } = require('node:fs');
		if (process.argv.slice(2).join(' ') !== 'install chromium') process.exit(1);
		const cache = process.env.PLAYWRIGHT_BROWSERS_PATH;
		mkdirSync(cache, { recursive: true });
		writeFileSync(cache + '/chromium', 'pinned Chromium');
	`
		);
	const base = commit(repo, 'Baseline');
	const first = candidate(
		repo,
		base,
		'first',
		'export const top = 2;\n// preserve merge context\nexport const bottom = 1;\n'
	);
	const second = candidate(
		repo,
		base,
		'second',
		'export const top = 1;\n// preserve merge context\nexport const bottom = 2;\n'
	);
	const failing = candidate(
		repo,
		base,
		'failing',
		'export const top = 1;\n// preserve merge context\nexport const bottom = 5;\n'
	);
	git(repo, 'switch', '-q', 'main');

	return { folder, repo, home, first, second, failing, notes, started };
}

function checkClientSource(notes: string): string {
	return String.raw`
		import { appendFileSync } from 'node:fs';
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
				note: async (item, text) => appendFileSync(${JSON.stringify(notes)}, 'note ' + item + ' ' + text + '\n')
			});
		} finally {
			clearInterval(timer);
			queue.close();
		}
	`;
}

export function holdCheckWorker({ home }: Fixture): () => void {
	const checks = join(home, 'checks');
	mkdirSync(checks, { recursive: true });
	const lock = new DatabaseSync(join(checks, 'worker.sqlite'));
	lock.exec('BEGIN IMMEDIATE');
	return () => lock.close();
}

function browserSetupCommand(): string {
	const needsDisplay = process.platform === 'linux' && existsSync('/usr/bin/xvfb-run');
	return [
		'test "${PLAYWRIGHT_BROWSERS_PATH##*/}" = playwright-browsers',
		'test -f "$PLAYWRIGHT_BROWSERS_PATH/chromium"',
		...(needsDisplay ? ['test -n "$DISPLAY"'] : [])
	].join(' && ');
}

function writeFixtureRepo(
	repo: string,
	client: string,
	started: string | undefined,
	browser: boolean
) {
	mkdirSync(repo);
	git(repo, 'init', '-q', '-b', 'main');
	git(repo, 'config', 'user.name', 'Check proof');
	git(repo, 'config', 'user.email', 'check-proof@example.invalid');
	const config = {
		schemaVersion: 1,
		setup: browser ? [{ fullOnly: true, command: browserSetupCommand() }] : [],
		link: [],
		runners: { vitest: 'bun {target}' },
		timeouts: { test: 20_000 }
	};
	write(repo, 'harness.verify.json', JSON.stringify(config));
	write(
		repo,
		'package.json',
		JSON.stringify({ scripts: { check: `bun ${JSON.stringify(client)}` } })
	);
	write(
		repo,
		'src/utils/values.js',
		'export const top = 1;\n// preserve merge context\nexport const bottom = 1;\n'
	);
	write(
		repo,
		'test/affected.test.ts',
		`
import { top, bottom } from '../src/utils/values.js';
const tree = top * bottom;
console.log('fixture values', top, bottom);
if (tree > 4) process.exit(1);
if (tree === 4 && ${Boolean(started)}) {
  await Bun.write(${JSON.stringify(started ?? '')}, String(process.pid));
  await Bun.sleep(20_000);
}
const result = Bun.spawnSync(['ps', '-o', 'nice=', '-p', String(process.pid)]);
if (Number(result.stdout.toString()) < 10) process.exit(1);
await Bun.sleep(250);
`
	);
	write(repo, 'test/unrelated.test.ts', 'throw new Error("Excluded test ran");\n');
	write(repo, 'eslint.config.mjs', 'export default [{}];\n');
}

function candidate(repo: string, base: string, name: string, content: string): string {
	git(repo, 'switch', '-qc', name, base);
	write(repo, 'src/utils/values.js', content);
	return commit(repo, name);
}

export function submit(
	fixture: Fixture,
	commit: string,
	item: string | undefined,
	options: { home?: string; exact?: boolean; supersede?: string } = {}
): Promise<Measurement> {
	const { home = fixture.home, exact = false } = options;
	return runCheckCommand(fixture, home, [
		'--commit',
		commit,
		...(item ? ['--item', item] : []),
		...(exact ? ['--exact'] : []),
		...(options.supersede ? ['--supersede', options.supersede] : [])
	]);
}

export function runCheckCommand(
	fixture: Fixture,
	home: string,
	args: string[]
): Promise<Measurement> {
	const started = performance.now();
	const child = spawn('bun', ['run', 'check', ...args, '--json'], {
		cwd: fixture.repo,
		env: {
			...process.env,
			GITHUB_ACTIONS: undefined,
			DISPLAY: '',
			HOME: fixture.folder,
			PLAYWRIGHT_BROWSERS_PATH: join(fixture.folder, 'other-project-browser-cache'),
			HARNESS_PROOF_CHECK_QUEUE: join(home, 'checks'),
			PATH: `${resolve('node_modules/.bin')}:${process.env.PATH}`,
			HARNESS_RESOURCES_HOME: join(home, 'resources'),
			HARNESS_RESOURCE_LEASE: '',
			HARNESS_TEST_LOAD_AVERAGE: '0,0,0',
			TRACKER_ITEM_ID: ''
		},
		stdio: ['ignore', 'pipe', 'pipe']
	});
	return readCheckResult(child, started);
}
