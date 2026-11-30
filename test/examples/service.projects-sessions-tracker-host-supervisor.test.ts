import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerHostSupervisorService } from '../../src/services/projects-sessions/TrackerHostSupervisorService';
import type { TrackerHostSupervisorOptions } from '../../src/services/projects-sessions/TrackerHostSupervisorService.types';
import { tryAcquireTrackerSqliteLease } from '../../src/adapters/projects-sessions/TrackerAdapterLeaseAdapter';
import { keepTrackerServing } from '../../src/services/projects-sessions/tracker-host-supervisor-service/keepTrackerServing';
import { maintainTrackerHost } from '../../src/services/projects-sessions/tracker-host-supervisor-service/maintainTrackerHost';

vi.mock('../../src/adapters/projects-sessions/TrackerAdapterLeaseAdapter', () => ({
	tryAcquireTrackerSqliteLease: vi.fn()
}));
vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/keepTrackerServing',
	() => ({
		keepTrackerServing: vi.fn()
	})
);
vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/maintainTrackerHost',
	() => ({
		maintainTrackerHost: vi.fn()
	})
);

const dirs: string[] = [];
const sanitizedOptions = {
	serve: ['fake-serve'],
	health: ['fake-health'],
	lockFile: '<tmp>/lock',
	pidFile: '<tmp>/pid'
};

function makeOptions(): TrackerHostSupervisorOptions {
	const dir = mkdtempSync(join(tmpdir(), 'tracker-host-supervisor-'));
	dirs.push(dir);
	return {
		serve: ['fake-serve'],
		health: ['fake-health'],
		log: join(dir, 'log'),
		lockFile: join(dir, 'lock'),
		pidFile: join(dir, 'pid')
	};
}

function makeRelease() {
	return vi.fn();
}

beforeEach(() => {
	vi.resetAllMocks();
});

afterEach(() => {
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('already-running returns without starting either loop', async () => {
	const options = makeOptions();
	const signal = new AbortController().signal;
	vi.mocked(tryAcquireTrackerSqliteLease).mockReturnValue(null);
	const result = await new TrackerHostSupervisorService(options).run(signal);
	expect(result).toBe('already-running');
	expect(tryAcquireTrackerSqliteLease).toHaveBeenCalledWith(options.lockFile);
	expect(keepTrackerServing).not.toHaveBeenCalled();
	expect(maintainTrackerHost).not.toHaveBeenCalled();
	expect(existsSync(options.pidFile)).toBe(false);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor',
			symbol: 'TrackerHostSupervisorService',
			state: 'already-running',
			evidence: 'examples-cases',
			file: 'already-running.json'
		},
		[
			{
				name: 'held lease returns already-running without side effects',
				input: { options: sanitizedOptions, leaseHeld: true },
				output: {
					result: 'already-running',
					leaseLockFileArgument: '<tmp>/lock',
					keepTrackerServingCalls: 0,
					maintainTrackerHostCalls: 0,
					pidFileExists: false
				}
			}
		]
	);
});

test('runs-both-and-cleans-up runs both loops with a pid file, then releases', async () => {
	const options = makeOptions();
	const signal = new AbortController().signal;
	const release = makeRelease();
	let observedContent = '';
	let observedMode = 0;
	vi.mocked(tryAcquireTrackerSqliteLease).mockReturnValue(release);
	vi.mocked(keepTrackerServing).mockImplementation(async (opts) => {
		observedContent = readFileSync(opts.pidFile, 'utf8');
		observedMode = statSync(opts.pidFile).mode & 0o777;
	});
	vi.mocked(maintainTrackerHost).mockResolvedValue(undefined);
	const result = await new TrackerHostSupervisorService(options).run(signal);
	expect(result).toBe('stopped');
	expect(observedContent).toBe(`${process.pid}\n`);
	expect(observedMode).toBe(0o600);
	expect(keepTrackerServing).toHaveBeenCalledTimes(1);
	expect(keepTrackerServing).toHaveBeenCalledWith(options, signal);
	expect(maintainTrackerHost).toHaveBeenCalledTimes(1);
	expect(maintainTrackerHost).toHaveBeenCalledWith(options, signal);
	expect(existsSync(options.pidFile)).toBe(false);
	expect(release).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor',
			symbol: 'TrackerHostSupervisorService',
			state: 'runs-both-and-cleans-up',
			evidence: 'examples-cases',
			file: 'runs-both-and-cleans-up.json'
		},
		[
			{
				name: 'both loops run while the pid file exists, then the pid file is removed and the lease released',
				input: { options: sanitizedOptions, leaseHeld: false },
				output: {
					result: 'stopped',
					pidFileContentMatchesProcess: true,
					pidFileMode: '0600',
					keepTrackerServingCalls: 1,
					maintainTrackerHostCalls: 1,
					pidFileExistsAfterRun: false,
					releaseCalls: 1
				}
			}
		]
	);
});

test('waits-for-both does not resolve until both loops finish', async () => {
	const options = makeOptions();
	const signal = new AbortController().signal;
	const release = makeRelease();
	let finishMaintain: () => void = () => {};
	vi.mocked(tryAcquireTrackerSqliteLease).mockReturnValue(release);
	vi.mocked(keepTrackerServing).mockResolvedValue(undefined);
	vi.mocked(maintainTrackerHost).mockReturnValue(
		new Promise<void>((resolve) => {
			finishMaintain = resolve;
		})
	);
	const running = new TrackerHostSupervisorService(options).run(signal);
	const onSettled = vi.fn();
	void running.then(onSettled);
	await setImmediate();
	expect(onSettled).not.toHaveBeenCalled();
	expect(release).not.toHaveBeenCalled();
	finishMaintain();
	await expect(running).resolves.toBe('stopped');
	expect(release).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor',
			symbol: 'TrackerHostSupervisorService',
			state: 'waits-for-both',
			evidence: 'examples-cases',
			file: 'waits-for-both.json'
		},
		[
			{
				name: 'run stays pending while the maintenance loop is unfinished',
				input: { options: sanitizedOptions, maintainTrackerHostFinishesLater: true },
				output: {
					pendingBeforeMaintainFinishes: true,
					releaseCallsBeforeFinish: 0,
					result: 'stopped',
					releaseCallsAfterFinish: 1
				}
			}
		]
	);
});

test('loop-failure-cleans-up still removes the pid file and releases', async () => {
	const options = makeOptions();
	const signal = new AbortController().signal;
	const release = makeRelease();
	vi.mocked(tryAcquireTrackerSqliteLease).mockReturnValue(release);
	vi.mocked(keepTrackerServing).mockRejectedValue(new Error('boom'));
	vi.mocked(maintainTrackerHost).mockResolvedValue(undefined);
	await expect(new TrackerHostSupervisorService(options).run(signal)).rejects.toThrow('boom');
	expect(release).toHaveBeenCalledTimes(1);
	expect(existsSync(options.pidFile)).toBe(false);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor',
			symbol: 'TrackerHostSupervisorService',
			state: 'loop-failure-cleans-up',
			evidence: 'examples-cases',
			file: 'loop-failure-cleans-up.json'
		},
		[
			{
				name: 'a rejected serve loop rejects run after pid file removal and lease release',
				input: { options: sanitizedOptions, keepTrackerServingError: 'boom' },
				output: {
					rejectedWith: 'boom',
					releaseCalls: 1,
					pidFileExistsAfterRun: false
				}
			}
		]
	);
});
