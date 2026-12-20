import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { expect, test, vi } from 'vitest';
import { retryCheckTimeout } from '../scripts/shared-checks/checkInvocation';
import { onlyVitestTimeouts } from '../scripts/shared-checks/checkTimeoutReporter';
import { scaledCheckTimeout, withTimeoutReporter } from '../scripts/shared-checks/checkTimeouts';
import type { CheckAttempt } from '../scripts/shared-checks/checkExecution.types';

test('deadline increases with load and is bounded at twice its base', () => {
	expect(scaledCheckTimeout(1000, 2, 10)).toBe(1000);
	expect(scaledCheckTimeout(1000, 15, 10)).toBe(2000);
	expect(scaledCheckTimeout(1000, 10, 10)).toBe(1500);
	expect(scaledCheckTimeout(1000, 80, 10)).toBe(2000);
});

test('a sliced test:e2e keeps the timeout reporter that the whole run has', () => {
	const extra = (...args: string[]) => withTimeoutReporter(args).length - args.length;
	expect(extra('bun', 'run', 'test:e2e')).toBe(2);
	expect(extra('bun', 'run', 'test:e2e', '--shard=2/4')).toBe(2);
	expect(extra('bun', 'run', 'test:e2e', '--grep=x')).toBe(0);
});

test('a genuine failure or lost cleanup prevents a timeout retry', async () => {
	const signal = new AbortController().signal;
	for (const outcome of [result('failed'), { ...result('timeout'), unknown: true }]) {
		const attempt = vi.fn(async () => outcome);
		expect(await retryCheckTimeout(signal, attempt)).toBe(outcome);
		expect(attempt).toHaveBeenCalledExactlyOnceWith(false);
	}
});

test.each(['passed', 'timeout'] as const)(
	'one serial retry returns %s and keeps the first log',
	async (status) => {
		const attempt = vi.fn(async (serial: boolean) => result(serial ? status : 'timeout'));
		const outcome = await retryCheckTimeout(new AbortController().signal, attempt);
		expect(attempt.mock.calls).toEqual([[false], [true]]);
		expect(outcome).toMatchObject({
			status,
			durationMs: 4,
			timeoutRetry: { log: 'timeout', durationMs: 2 }
		});
	}
);

test('a Vitest run-level error alongside a timed-out test is a genuine failure', () => {
	const files = [
		{ tasks: [{ result: { state: 'fail', errors: [{ message: 'Test timed out in 5000ms.' }] } }] }
	];
	expect(onlyVitestTimeouts(files, [])).toBe(true);
	expect(onlyVitestTimeouts(files, [{ message: 'Unhandled rejection' }])).toBe(false);
	expect(onlyVitestTimeouts(files, [{ message: 'Test timed out in 5000ms.' }])).toBe(false);
	expect(onlyVitestTimeouts([{ result: { state: 'fail' } }], [])).toBe(false);
	expect(onlyVitestTimeouts([], [])).toBe(false);
});

test('the real Vitest reporter records timeout-only and mixed failures separately', () => {
	const directory = mkdtempSync(join(tmpdir(), 'harness-vitest-timeout-'));
	try {
		expect(runVitestFixture(directory, false)).toBe('true');
		expect(runVitestFixture(directory, true)).toBe('false');
	} finally {
		rmSync(directory, { recursive: true, force: true });
	}
}, 60_000);

function runVitestFixture(directory: string, mixed: boolean): string {
	const check = join(directory, 'sample.test.js');
	const report = join(directory, 'report');
	writeFileSync(
		check,
		[
			"test('too slow', () => new Promise(() => {}), 50);",
			mixed ? "test('real failure', () => expect(1).toBe(2));" : ''
		].join('\n')
	);
	const args = withTimeoutReporter([
		'bun',
		'x',
		'--no-install',
		'vitest',
		'run',
		'--globals',
		'--maxWorkers=1'
	]);
	const child = spawnSync(
		process.execPath,
		[resolve('node_modules/vitest/vitest.mjs'), ...args.slice(4)],
		{
			cwd: directory,
			env: { ...process.env, HARNESS_RESOURCE_CHECK_TIMEOUT_RESULT: report },
			encoding: 'utf8',
			timeout: 25_000
		}
	);
	expect(child.status, child.stderr).toBe(1);
	return readFileSync(report, 'utf8');
}

function result(status: CheckAttempt['status']): CheckAttempt {
	return {
		status,
		exitCode: 1,
		durationMs: 2,
		timedOut: false,
		survivors: [],
		unknown: false,
		resisted: 0,
		stopped: 0,
		log: { path: status, bytes: 0, sha256: '' }
	};
}
