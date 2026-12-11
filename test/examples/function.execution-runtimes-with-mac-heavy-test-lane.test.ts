import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers';
import { afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { withMacHeavyTestLane } from '../../src/utils/execution-runtimes/withMacHeavyTestLane';
import type { LaneHost } from '../../src/utils/execution-runtimes/withMacHeavyTestLane.types';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

type Env = Record<string, string | undefined>;
type Run = (env: Env, beforeStart: () => Promise<void>) => Promise<unknown>;

const unitId = 'function.execution-runtimes-with-mac-heavy-test-lane';
const symbol = 'withMacHeavyTestLane';
const evidence = 'examples-cases';
const lockName = '.harness-full-check.lock';
const spawned = vi.mocked(spawn);
const originalPlatform = Object.getOwnPropertyDescriptor(process, 'platform');
const createdDirs: string[] = [];

function setPlatform(value: string) {
	Object.defineProperty(process, 'platform', { value, configurable: true });
}

function freshDir(): string {
	const dir = mkdtempSync(join(tmpdir(), 'mac-heavy-lane-'));
	createdDirs.push(dir);
	return dir;
}

function makeHost(directory: string, cores = 8, load = () => [1, 1]): LaneHost {
	return { directory, cores, load };
}

/** Fake lockf children exit with each scripted code on the next tick. */
function scriptExits(...codes: number[]) {
	const queue = [...codes];
	spawned.mockImplementation((() => {
		const child = new EventEmitter();
		setImmediate(() => child.emit('exit', queue.shift() ?? 0));
		return child;
	}) as never);
}

/** Starts one lane call on the stubbed platform and records what run received. */
function startLane(
	options: {
		host?: LaneHost;
		enabled?: boolean;
		platform?: string;
		env?: Env;
		waitTimeoutMs?: number;
	},
	body?: Run
) {
	const seen: { env?: unknown; beforeResult?: unknown } = {};
	const run = vi.fn(
		body ??
			(async (env: Env, beforeStart: () => Promise<void>) => {
				seen.env = env;
				seen.beforeResult = await beforeStart();
				return 'ok';
			})
	);
	setPlatform(options.platform ?? 'darwin');
	const { enabled = true, env = { A: '1' }, waitTimeoutMs, host } = options;
	const done = withMacHeavyTestLane(
		{ enabled, signal: new AbortController().signal, waitTimeoutMs, env },
		run,
		host
	);
	return { done, run, seen };
}

const waiting = (reason: string) => `[harness resources] Waiting: ${reason}`;
function record(state: string, cases: Array<{ name: string; input: unknown; output: unknown }>) {
	recordExampleCases({ unitId, symbol, state, evidence, file: `${state}.json` }, cases);
}

afterEach(() => {
	if (originalPlatform) Object.defineProperty(process, 'platform', originalPlatform);
	for (const dir of createdDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
	spawned.mockReset();
	vi.restoreAllMocks();
});

test('bypass: disabled, non-macOS or already held lanes run directly', async () => {
	const host = makeHost(freshDir());
	const disabledEnv = { A: '1' };
	const heldEnv = { HARNESS_RESOURCE_HEAVY_TEST_LANE: '1', HARNESS_RESOURCE_LEASE: 'fake' };
	const disabled = startLane({ host, enabled: false, env: disabledEnv });
	const linux = startLane({ host, platform: 'linux' });
	const held = startLane({ host, env: heldEnv });
	expect(await Promise.all([disabled.done, linux.done, held.done])).toEqual(['ok', 'ok', 'ok']);
	expect(disabled.seen.env).toBe(disabledEnv);
	expect(disabled.seen.beforeResult).toBeUndefined();
	expect(held.seen.env).toBe(heldEnv);
	expect(spawned).not.toHaveBeenCalled();
	scriptExits(0);
	const laneOnly = startLane({ host, env: { HARNESS_RESOURCE_HEAVY_TEST_LANE: '1' } });
	expect(await laneOnly.done).toBe('ok');
	expect(spawned).toHaveBeenCalledTimes(1);
	record('bypass', [
		{ name: 'disabled lane runs directly', input: { enabled: false }, output: 'ok' },
		{ name: 'linux runs directly', input: { platform: 'linux' }, output: 'ok' },
		{ name: 'held lease runs directly', input: { held: true }, output: 'ok' },
		{ name: 'lane variable without lease acquires', input: { lane: true }, output: 'ok' }
	]);
});

test('acquires: acquires the lock and marks the run environment', async () => {
	scriptExits(0);
	const dir = freshDir();
	const env = { A: '1' };
	const lane = startLane({ host: makeHost(dir), env });
	expect(await lane.done).toBe('ok');
	expect(lane.seen.env).toEqual({ A: '1', HARNESS_RESOURCE_HEAVY_TEST_LANE: '1' });
	expect(env).toEqual({ A: '1' });
	expect(spawned).toHaveBeenCalledWith(
		'/usr/bin/lockf',
		['-s', '-t', '0', '3'],
		expect.objectContaining({
			stdio: ['ignore', 'ignore', 'inherit', expect.any(Number)]
		})
	);
	expect(existsSync(join(dir, lockName))).toBe(true);
	record('acquires', [
		{ name: 'lock exit 0 marks run environment', input: { lockf: 0 }, output: { lane: '1' } }
	]);
});

test('second-lane: ten-core hosts try a second lane when the first is busy', async () => {
	scriptExits(75, 0);
	const dir = freshDir();
	const lane = startLane({ host: makeHost(dir, 10) });
	expect(await lane.done).toBe('ok');
	expect(spawned).toHaveBeenCalledTimes(2);
	expect(existsSync(join(dir, lockName))).toBe(true);
	expect(existsSync(join(dir, `${lockName}.2`))).toBe(true);
	record('second-lane', [
		{ name: 'first lane busy then second lane acquired', input: { cores: 10 }, output: 'ok' }
	]);
});

test('busy-times-out: all lanes busy waits and respects the wait timeout', async () => {
	const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
	scriptExits(75, 75, 75);
	const dir = freshDir();
	const lane = startLane({ host: makeHost(dir), waitTimeoutMs: 50 });
	await expect(lane.done).rejects.toThrow();
	expect(lane.run).not.toHaveBeenCalled();
	const notice = '[harness resources] Waiting: all macOS heavy test lanes are occupied';
	expect(errorSpy.mock.calls.filter(([message]) => message === notice)).toHaveLength(1);
	expect(existsSync(join(dir, `${lockName}.2`))).toBe(false);
	record('busy-times-out', [
		{ name: 'busy lane waits then times out', input: { lockf: 75 }, output: 'rejected' }
	]);
});

test('load-hold: high load holds before any lock attempt', async () => {
	const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
	const dir = freshDir();
	const oneMinute = startLane({ host: makeHost(dir, 8, () => [15, 1]), waitTimeoutMs: 50 });
	await expect(oneMinute.done).rejects.toThrow();
	expect(errorSpy).toHaveBeenCalledWith(waiting('1-min load 15.00 (need under 15)'));
	errorSpy.mockClear();
	const fiveMinutes = startLane({ host: makeHost(dir, 8, () => [1, 12.5]), waitTimeoutMs: 50 });
	await expect(fiveMinutes.done).rejects.toThrow();
	expect(errorSpy).toHaveBeenCalledWith(waiting('5-min load 12.50 (need at most 12)'));
	expect(spawned).not.toHaveBeenCalled();
	expect([oneMinute.run, fiveMinutes.run].some((run) => run.mock.calls.length > 0)).toBe(false);
	record('load-hold', [
		{ name: '1-minute load at 15 holds', input: { load: [15, 1] }, output: 'rejected' },
		{ name: '5-minute load above 12 holds', input: { load: [1, 12.5] }, output: 'rejected' }
	]);
});

test('lockf-error: another lockf exit code is an ExpectedCliError', async () => {
	scriptExits(1);
	const lane = startLane({ host: makeHost(freshDir()) });
	await expect(lane.done).rejects.toMatchObject({
		name: 'ExpectedCliError',
		message: 'Could not acquire a macOS heavy test lane (lockf 1)'
	});
	expect(lane.run).not.toHaveBeenCalled();
	record('lockf-error', [
		{ name: 'lockf exit 1 is an expected CLI error', input: { lockf: 1 }, output: 'rejected' }
	]);
});

test('before-start: beforeStart rechecks load before starting', async () => {
	const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
	scriptExits(0, 0);
	const dir = freshDir();
	let load = [1, 1];
	const hot = startLane(
		{ host: makeHost(dir, 8, () => load), waitTimeoutMs: 60 },
		async (_env, beforeStart) => {
			load = [20, 1];
			await beforeStart();
			return 'no';
		}
	);
	await expect(hot.done).rejects.toThrow();
	expect(errorSpy).toHaveBeenCalledWith(waiting('1-min load 20.00 (need under 15)'));
	load = [1, 1];
	const calm = startLane({ host: makeHost(dir, 8, () => load) });
	expect(await calm.done).toBe('ok');
	expect(calm.seen.beforeResult).toBeUndefined();
	record('before-start', [
		{ name: 'load spike during run holds the start', input: { load: [20, 1] }, output: 'rejected' },
		{ name: 'calm load starts at once', input: { load: [1, 1] }, output: 'ok' }
	]);
});
