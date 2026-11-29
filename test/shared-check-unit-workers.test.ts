import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';
import { resourceConfigSchema, mib } from '../src/core/execution-runtimes/resourceTypes';
import type { IsolatedResult } from '../src/utils/reports-media/run-isolated/runIsolated';
import {
	primaryShardBootstrap,
	runSplitUnitCheck
} from '../scripts/shared-checks/checkPrimaryDispatch';
import {
	unitTestCommand,
	unitWorkerArguments,
	unitWorkerBudget,
	unsafeShardCleanup
} from '../scripts/shared-checks/checkUnitWorkers';
import { snapshot } from './support/resourceFixture';

const check = { id: 'test:unit', command: unitTestCommand };

describe('shared release unit workers', () => {
	test('uses current CPU and memory headroom, the inherited budget, and the four-worker cap', () => {
		const config = resourceConfigSchema.parse({});
		const idle = snapshot({
			usableCores: 10,
			logicalCores: 10,
			cpuAvailableCores: 10,
			memoryTotalBytes: 32_768 * mib,
			memoryAvailableBytes: 16_384 * mib
		});
		expect(unitWorkerBudget(idle, config, 10)).toBe(4);
		expect(unitWorkerBudget(idle, config, 2)).toBe(2);
		expect(unitWorkerBudget({ ...idle, cpuAvailableCores: 3.9 }, config, 4)).toBe(2);
		expect(unitWorkerBudget({ ...idle, memoryAvailableBytes: 7_680 * mib }, config, 4)).toBe(2);
		expect(unitWorkerBudget({ ...idle, status: 'unavailable' }, config, 4)).toBe(1);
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
