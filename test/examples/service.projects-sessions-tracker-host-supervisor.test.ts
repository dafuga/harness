import { existsSync, readFileSync, rmSync, statSync } from 'node:fs';
import { setImmediate as nextTurn } from 'node:timers/promises';
import { join } from 'node:path';
import { afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { TrackerHostSupervisorService } from '../../src/services/projects-sessions/TrackerHostSupervisorService';
import { tryAcquireTrackerSqliteLease } from '../../src/adapters/projects-sessions/TrackerAdapterLeaseAdapter';
import { keepTrackerServing } from '../../src/services/projects-sessions/tracker-host-supervisor-service/keepTrackerServing';
import { maintainTrackerHost } from '../../src/services/projects-sessions/tracker-host-supervisor-service/maintainTrackerHost';
import { createTempDirectorySync } from '../support/temporary';

vi.mock('../../src/adapters/projects-sessions/TrackerAdapterLeaseAdapter', () => ({
	tryAcquireTrackerSqliteLease: vi.fn()
}));
vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/keepTrackerServing',
	() => ({ keepTrackerServing: vi.fn() })
);
vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/maintainTrackerHost',
	() => ({ maintainTrackerHost: vi.fn() })
);

const unitId = 'service.projects-sessions-tracker-host-supervisor';
const symbol = 'TrackerHostSupervisorService.run';
const evidence = 'examples-cases';
const lease = vi.mocked(tryAcquireTrackerSqliteLease);
const keep = vi.mocked(keepTrackerServing);
const maintain = vi.mocked(maintainTrackerHost);
const dirs: string[] = [];

function setup() {
	const dir = createTempDirectorySync('tracker-supervisor-');
	dirs.push(dir);
	return {
		serve: ['fake-serve'],
		health: ['fake-health'],
		log: join(dir, 'log'),
		lockFile: join(dir, 'lock'),
		pidFile: join(dir, 'pid')
	};
}

afterEach(() => {
	vi.resetAllMocks();
	for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

test('a held lease returns already-running without side effects', async () => {
	const options = setup();
	lease.mockReturnValue(null);
	const signal = new AbortController().signal;
	const result = await new TrackerHostSupervisorService(options).run(signal);
	expect(result).toBe('already-running');
	expect(lease).toHaveBeenCalledWith(options.lockFile);
	expect(keep).not.toHaveBeenCalled();
	expect(maintain).not.toHaveBeenCalled();
	expect(existsSync(options.pidFile)).toBe(false);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'already-running',
			evidence,
			file: 'already-running.json'
		},
		[
			{
				name: 'held lease returns already-running',
				input: { serve: options.serve },
				output: result
			}
		]
	);
});

test('runs both loops with a pid file, then removes it and releases', async () => {
	const options = setup();
	const release = vi.fn();
	lease.mockReturnValue(release);
	let pidContent = '';
	let pidMode = 0;
	keep.mockImplementation(async () => {
		pidContent = readFileSync(options.pidFile, 'utf8');
		pidMode = statSync(options.pidFile).mode & 0o777;
	});
	maintain.mockResolvedValue(undefined);
	const signal = new AbortController().signal;
	const result = await new TrackerHostSupervisorService(options).run(signal);
	expect(result).toBe('stopped');
	expect(pidContent).toBe(`${process.pid}\n`);
	expect(pidMode).toBe(0o600);
	expect(keep).toHaveBeenCalledTimes(1);
	expect(keep).toHaveBeenCalledWith(options, signal);
	expect(maintain).toHaveBeenCalledTimes(1);
	expect(maintain).toHaveBeenCalledWith(options, signal);
	expect(existsSync(options.pidFile)).toBe(false);
	expect(release).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'runs-both-and-cleans-up',
			evidence,
			file: 'runs-both-and-cleans-up.json'
		},
		[
			{
				name: 'both loops run, then pid file is removed and lease released',
				input: { serve: options.serve },
				output: result
			}
		]
	);
});

test('does not resolve until both loops finish', async () => {
	const options = setup();
	const release = vi.fn();
	lease.mockReturnValue(release);
	keep.mockResolvedValue(undefined);
	let finishMaintain: () => void = () => {};
	maintain.mockReturnValue(
		new Promise<void>((resolve) => {
			finishMaintain = resolve;
		})
	);
	const settled = vi.fn();
	const pending = new TrackerHostSupervisorService(options)
		.run(new AbortController().signal)
		.then(settled);
	await nextTurn();
	expect(settled).not.toHaveBeenCalled();
	expect(release).not.toHaveBeenCalled();
	finishMaintain();
	await pending;
	expect(settled).toHaveBeenCalledWith('stopped');
	expect(release).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'waits-for-both',
			evidence,
			file: 'waits-for-both.json'
		},
		[
			{
				name: 'run waits for the slower loop before resolving',
				input: { serve: options.serve },
				output: 'stopped'
			}
		]
	);
});

test('a failing loop still removes the pid file and releases', async () => {
	const options = setup();
	const release = vi.fn();
	lease.mockReturnValue(release);
	keep.mockRejectedValue(new Error('boom'));
	maintain.mockResolvedValue(undefined);
	await expect(
		new TrackerHostSupervisorService(options).run(new AbortController().signal)
	).rejects.toThrow('boom');
	expect(existsSync(options.pidFile)).toBe(false);
	expect(release).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId,
			symbol,
			state: 'loop-failure-cleans-up',
			evidence,
			file: 'loop-failure-cleans-up.json'
		},
		[
			{
				name: 'failing loop rethrows and still cleans up',
				input: { serve: options.serve },
				error: 'boom'
			}
		]
	);
});
