import { isolatedNucResult } from './shared-check-result.fixture';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test, vi } from 'vitest';
import { resourceConfigSchema, mib } from '../src/core/execution-runtimes/resourceTypes';
import type { IsolatedResult } from '../src/utils/reports-media/run-isolated/runIsolated';
import { invokeCheck } from '../scripts/shared-checks/checkInvocation';
import {
	primaryShardBootstrap,
	runSplitUnitCheck
} from '../scripts/shared-checks/checkPrimaryDispatch';
import {
	landingUnitWorkers,
	preferredUnitWorkers,
	unitTestCommand,
	unitWorkerArguments,
	unitWorkerBudget,
	unsafeShardCleanup
} from '../scripts/shared-checks/checkUnitWorkers';
import { snapshot } from './support/resourceFixture';

const check = { id: 'test:unit', command: unitTestCommand };
const idle = snapshot({
	usableCores: 10,
	logicalCores: 10,
	cpuAvailableCores: 10,
	memoryTotalBytes: 32_768 * mib,
	memoryAvailableBytes: 16_384 * mib
});

describe('shared release unit workers', () => {
	test('uses live CPU and memory headroom while keeping the 4-core / 8 GB reserve', () => {
		const config = resourceConfigSchema.parse({});
		expect(unitWorkerBudget(idle, config)).toBe(4);
		expect(unitWorkerBudget(idle, config, 2)).toBe(2);
		expect(unitWorkerBudget({ ...idle, cpuAvailableCores: 3.9 }, config)).toBe(1);
		expect(unitWorkerBudget({ ...idle, memoryAvailableBytes: 7_680 * mib }, config)).toBe(1);
		expect(unitWorkerBudget({ ...idle, status: 'unavailable' }, config)).toBe(1);
		const mac18 = {
			...idle,
			usableCores: 18,
			logicalCores: 18,
			cpuAvailableCores: 18,
			memoryTotalBytes: 36_864 * mib,
			memoryAvailableBytes: 28_672 * mib
		};
		expect(unitWorkerBudget(mac18, config)).toBe(10);
		expect(unitWorkerBudget({ ...mac18, cpuAvailableCores: 10 }, config)).toBe(6);
	});

	test('a landing keeps a share of a busy computer unless memory or a limit forbids it', async () => {
		const nuc = { ...idle, usableCores: 8, logicalCores: 8, cpuAvailableCores: 2 };
		const read = (sample: typeof idle) => ({ home: tmpdir(), snapshot: async () => sample });
		expect(await preferredUnitWorkers(read(nuc), {}, 24)).toBe(1);
		expect(await landingUnitWorkers(read(nuc), {}, 24)).toBe(3);
		expect(await landingUnitWorkers(read(nuc), {}, 2)).toBe(2);
		const lowMemory = { ...nuc, memoryAvailableBytes: 9_000 * mib };
		expect(await landingUnitWorkers(read(lowMemory), {}, 24)).toBe(1);
		const pressured = { ...nuc, memoryPressure: 'warning' as const };
		expect(await landingUnitWorkers(read(pressured), {}, 24)).toBe(1);
		const limit = { HARNESS_SHARED_CHECK_MAX_WORKERS: '1' };
		expect(await landingUnitWorkers(read(nuc), limit, 24)).toBe(1);
	});

	test('keeps the unit script exclusion and sets the runner cap explicitly', () => {
		const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));
		expect(scripts['test:unit']).toContain('vitest run --exclude "test/**/*.e2e.test.ts"');
		expect(unitWorkerArguments(check, 3)).toEqual([
			...unitTestCommand,
			'--maxWorkers=3',
			'--minWorkers=1'
		]);
		expect(unitWorkerArguments({ id: 'test:e2e', command: ['bun', 'run', 'test:e2e'] }, 3)).toEqual(
			['bun', 'run', 'test:e2e']
		);
	});

	test('verifies the published commit and tree before checking out source on the primary', () => {
		const commit = 'a'.repeat(40);
		const tree = 'b'.repeat(40);
		const command = primaryShardBootstrap({ repo: '', base: commit, commit, tree });
		const checkout = command.indexOf('worktree add');
		expect(command.indexOf('merge-base --is-ancestor')).toBeLessThan(checkout);
		expect(command.indexOf(`${commit}^{tree}`)).toBeLessThan(checkout);
		expect(spawnSync('/bin/sh', ['-n'], { input: command }).status).toBe(0);
		expect(primaryShardBootstrap({ repo: '', base: commit, commit: 'bad; value', tree })).toBe(
			'exit 75'
		);
	});
});

describe('shared check worker caps', () => {
	test('caps Playwright batch checks and honors HARNESS_SHARED_CHECK_MAX_WORKERS', async () => {
		expect(
			unitWorkerArguments(
				{
					id: 'batch:playwright:.:2',
					command: ['bun', 'x', '--no-install', 'playwright', 'test', 'a.spec.ts']
				},
				2
			)
		).toEqual(['bun', 'x', '--no-install', 'playwright', 'test', 'a.spec.ts', '--workers=2']);
		const home = mkdtempSync(join(tmpdir(), 'harness-workers-'));
		try {
			const resources = { home, snapshot: async () => idle };
			expect(await preferredUnitWorkers(resources, {})).toBe(4);
			expect(await preferredUnitWorkers(resources, {}, 2)).toBe(2);
			const env = { HARNESS_SHARED_CHECK_MAX_WORKERS: '1' };
			expect(await preferredUnitWorkers(resources, env)).toBe(1);
		} finally {
			rmSync(home, { recursive: true, force: true });
		}
	});
});

describe('primary shard results', () => {
	test('falls back to only the remaining local partition when primary admission fails', async () => {
		const local = vi.fn(async (shard: typeof check) => runResult(0, shard.command.at(-1)!));
		const primary = vi.fn(async () => runResult(75, 'primary'));
		const result = await runSplitUnitCheck(check, new AbortController().signal, { local, primary });
		expect(local.mock.calls.map(([option]) => option.command.at(-1))).toEqual([
			'--shard=1/2',
			'--shard=2/2'
		]);
		expect(result.status).toBe('passed');
		expect(result.shardLogs).toEqual(['--shard=1/2', 'primary', '--shard=2/2']);
	});

	test.each([
		[75, true],
		[124, true],
		[unsafeShardCleanup, false]
	])('preserves unsafe primary cleanup for exit %s', async (code, unknown) => {
		const local = vi.fn(async () => runResult(0, 'local'));
		const result = await runSplitUnitCheck(check, new AbortController().signal, {
			local,
			primary: async () => ({ ...runResult(code, 'primary'), unknown })
		});
		expect(result).toMatchObject({ status: 'failed', unknown: true });
		expect(local).toHaveBeenCalledOnce();
	});

	test.each([
		[0, 'passed'],
		[66, 'failed'],
		[124, 'timeout']
	] as const)(
		'preserves a completed primary result (exit %s) without repeating its partition',
		async (code, status) => {
			const local = vi.fn(async () => runResult(0, 'local'));
			const result = await runSplitUnitCheck(check, new AbortController().signal, {
				local,
				primary: async () => runResult(code, 'primary')
			});
			expect(result.status).toBe(status);
			expect(local).toHaveBeenCalledOnce();
			expect(result.shardLogs).toEqual(['local', 'primary']);
		}
	);
});

describe('headless Linux display wrapper', () => {
	const hasXvfb = process.platform === 'linux' && existsSync('/usr/bin/xvfb-run');

	test.skipIf(!hasXvfb)(
		'wraps browser checks with xvfb-run on Linux when DISPLAY is unset and leaves others alone',
		async () => {
			const folder = mkdtempSync(join(tmpdir(), 'harness-check-display-'));
			const run = (browser: boolean, env: Record<string, string | undefined>) =>
				invokeCheck(
					{
						candidate: { repo: folder, base: 'a', commit: 'b', tree: 'c' },
						directory: folder,
						queue: { home: folder },
						signal: new AbortController().signal,
						env: {},
						resources: {} as never,
						beforeStart: async () => {}
					},
					{ env, track: () => {} } as never,
					{ id: 'display-probe', command: ['/bin/sh', '-c', 'printf "%s" "$DISPLAY"'], browser },
					1
				);
			try {
				const wrapped = await run(true, { PATH: process.env.PATH });
				expect(wrapped.status).toBe('passed');
				expect(readFileSync(wrapped.log.path, 'utf8')).toMatch(/^:\d+$/);

				const nonBrowser = await run(false, { PATH: process.env.PATH });
				expect(nonBrowser.status).toBe('passed');
				expect(readFileSync(nonBrowser.log.path, 'utf8')).toBe('');

				const existing = await run(true, { PATH: process.env.PATH, DISPLAY: ':42' });
				expect(existing.status).toBe('passed');
				expect(readFileSync(existing.log.path, 'utf8')).toBe(':42');

				symlinkSync('/bin/sh', join(folder, 'sh'));
				const noXvfb = await run(true, { PATH: folder });
				expect(noXvfb.status).toBe('passed');
				expect(readFileSync(noXvfb.log.path, 'utf8')).toBe('');
			} finally {
				rmSync(folder, { recursive: true, force: true });
			}
		}
	);
});

function runResult(exitCode: number, path: string): IsolatedResult {
	return {
		exitCode,
		status: exitCode === 0 ? 'passed' : 'failed',
		timedOut: false,
		durationMs: 1,
		survivors: [],
		stopped: 0,
		resisted: 0,
		unknown: false,
		log: { path, bytes: 0, sha256: '' }
	};
}

describe.skipIf(process.platform !== 'linux' || process.arch !== 'x64')(
	'MOCK Linux exact worker',
	() => {
		test.each(['valid', 'disabled', 'origin', 'tree', 'plan', 'dirty', 'failure'])(
			'runs %s in an isolated snapshot',
			(mode) => {
				const result = isolatedNucResult(mode);
				expect(result.files).toEqual(['linux-worker']);
				expect(result.sibling).toBe('untouched');
				expect(result.status).toBe(mode === 'valid' ? 0 : 75);
				expect(result.output).toEqual(mode === 'valid' ? [result.expected] : []);
				if (mode === 'valid')
					expect(result.steps).toEqual([
						'mock-install',
						'setup:1',
						'static:types:.',
						'test/tracker-ember-routing.test.ts'
					]);
				else
					expect(result.steps).toEqual(['dirty', 'failure'].includes(mode) ? ['mock-install'] : []);
			}
		);
	}
);
