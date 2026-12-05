import { afterEach, beforeEach, test, vi } from 'vitest';
import { setTimeout as delay } from 'node:timers/promises';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import type { TrackerHostSupervisorOptions } from '../../src/services/projects-sessions/TrackerHostSupervisorService.types';
import { maintainTrackerHost } from '../../src/services/projects-sessions/tracker-host-supervisor-service/maintainTrackerHost';
import {
	appendingTrackerChild,
	supervisorLog
} from '../../src/services/projects-sessions/tracker-host-supervisor-service/appendingTrackerChild';
import { rotateSupervisedLog } from '../../src/services/projects-sessions/tracker-host-supervisor-service/rotateSupervisedLog';

const unitId = 'service.projects-sessions-tracker-host-supervisor-service-maintain-tracker-host';
const clock = vi.hoisted(() => ({ now: 0 }));

vi.mock('node:timers/promises', () => ({
	setTimeout: vi.fn(() => Promise.resolve())
}));

vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/appendingTrackerChild',
	() => ({
		appendingTrackerChild: vi.fn(() => Promise.resolve('code 0')),
		supervisorLog: vi.fn()
	})
);

vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/rotateSupervisedLog',
	() => ({ rotateSupervisedLog: vi.fn() })
);

/** Each simulated wait adds its duration to the fake clock and resolves at once. */
function advanceClock(ms: number): Promise<void> {
	clock.now += ms;
	return Promise.resolve();
}

function resetMocks(): void {
	clock.now = 0;
	vi.mocked(delay)
		.mockReset()
		.mockImplementation(advanceClock as unknown as typeof delay);
	vi.mocked(appendingTrackerChild).mockReset().mockResolvedValue('code 0');
	vi.mocked(supervisorLog).mockReset();
	vi.mocked(rotateSupervisedLog).mockReset();
	vi.spyOn(Date, 'now').mockImplementation(() => clock.now);
}

function makeOptions(
	nextHealthAt: TrackerHostSupervisorOptions['nextHealthAt'],
	maintenanceMs?: number
): TrackerHostSupervisorOptions {
	const base = {
		serve: ['s'],
		health: ['fake-health'],
		log: '/fake/log',
		lockFile: '/l',
		pidFile: '/p',
		nextHealthAt
	};
	return maintenanceMs === undefined ? base : { ...base, maintenanceMs };
}

/** The observable trace of one maintenance loop, in plain JSON values. */
function observedTrace() {
	return {
		delayWaitsMs: vi.mocked(delay).mock.calls.map(([ms]) => ms),
		rotations: vi.mocked(rotateSupervisedLog).mock.calls.length,
		healthRuns: vi.mocked(appendingTrackerChild).mock.calls.length,
		logs: vi.mocked(supervisorLog).mock.calls.map(([, message]) => message)
	};
}

function recordState(state: string, name: string, input: unknown, output: unknown): void {
	recordExampleCases(
		{
			unitId,
			symbol: 'maintainTrackerHost',
			state,
			evidence: 'examples-cases',
			file: `${state}.json`
		},
		[{ name, input, output }]
	);
}

beforeEach(resetMocks);

afterEach(() => {
	vi.restoreAllMocks();
});

test('runs health once due while rotating every tick', async () => {
	const ac = new AbortController();
	const nextHealthAt = vi.fn((now: number, first: boolean) => (first ? 250 : now + 10000));
	const options = makeOptions(nextHealthAt, 100);
	vi.mocked(supervisorLog).mockImplementation(() => ac.abort());

	await maintainTrackerHost(options, ac.signal);

	expect(vi.mocked(delay).mock.calls.map(([ms]) => ms)).toEqual([100, 100, 50]);
	expect(rotateSupervisedLog).toHaveBeenCalledTimes(3);
	expect(rotateSupervisedLog).toHaveBeenCalledWith(options);
	expect(appendingTrackerChild).toHaveBeenCalledTimes(1);
	const [command, log, signal] = vi.mocked(appendingTrackerChild).mock.calls[0];
	expect(command).toEqual(['fake-health']);
	expect(log).toBe('/fake/log');
	expect(signal).toBeInstanceOf(AbortSignal);
	expect(signal).not.toBe(ac.signal);
	expect(signal.aborted).toBe(true);
	expect(supervisorLog).toHaveBeenCalledWith('/fake/log', 'health check finished (code 0)');
	recordState(
		'runs-health-when-due',
		'ticks rotate until the first health run is due, then run it once',
		{ maintenanceMs: 100, firstHealthAt: 250, clockStart: 0 },
		observedTrace()
	);
});

test('reschedules the next health run from nextHealthAt after a run', async () => {
	const ac = new AbortController();
	const nextHealthAt = vi.fn((now: number, first: boolean) => (first ? 100 : now + 200));
	const options = makeOptions(nextHealthAt, 100);
	let logs = 0;
	vi.mocked(supervisorLog).mockImplementation(() => {
		logs += 1;
		if (logs === 2) ac.abort();
	});

	await maintainTrackerHost(options, ac.signal);

	expect(nextHealthAt.mock.calls).toEqual([
		[0, true],
		[100, false],
		[300, false]
	]);
	expect(vi.mocked(delay).mock.calls.map(([ms]) => ms)).toEqual([100, 100, 100]);
	expect(appendingTrackerChild).toHaveBeenCalledTimes(2);
	recordState(
		'reschedules',
		'second health run is scheduled from the first run instant',
		{ firstHealthAt: 100, intervalMs: 200 },
		{ nextHealthAtCalls: nextHealthAt.mock.calls, ...observedTrace() }
	);
});

test('abort during the wait returns before rotating or checking health', async () => {
	const ac = new AbortController();
	const nextHealthAt = vi.fn((now: number, first: boolean) => (first ? 250 : now + 10000));
	const options = makeOptions(nextHealthAt, 100);
	vi.mocked(delay).mockImplementation(() => {
		ac.abort();
		return Promise.reject(new Error('aborted'));
	});

	await expect(maintainTrackerHost(options, ac.signal)).resolves.toBeUndefined();

	expect(delay).toHaveBeenCalledTimes(1);
	expect(rotateSupervisedLog).not.toHaveBeenCalled();
	expect(appendingTrackerChild).not.toHaveBeenCalled();
	recordState(
		'abort-during-wait',
		'aborting the wait resolves without rotating or checking health',
		{ maintenanceMs: 100, firstHealthAt: 250, abortDuringWait: true },
		observedTrace()
	);
});

test('a due time in the past waits the one millisecond minimum', async () => {
	const ac = new AbortController();
	clock.now = 1000;
	const nextHealthAt = vi.fn((_now: number, first: boolean) => (first ? 500 : 999999));
	const options = makeOptions(nextHealthAt, 100);
	vi.mocked(supervisorLog).mockImplementation(() => ac.abort());

	await maintainTrackerHost(options, ac.signal);

	expect(delay).toHaveBeenNthCalledWith(1, 1, undefined, { signal: ac.signal });
	expect(appendingTrackerChild).toHaveBeenCalledTimes(1);
	recordState(
		'minimum-wait',
		'an overdue health time is waited as one millisecond',
		{ clockStart: 1000, firstHealthAt: 500, maintenanceMs: 100 },
		observedTrace()
	);
});

test('the default maintenance interval is 60000 ms', async () => {
	const ac = new AbortController();
	const nextHealthAt = vi.fn((now: number) => now + 3600000);
	const options = makeOptions(nextHealthAt);
	vi.mocked(delay).mockImplementation(((ms: number) => {
		ac.abort();
		return advanceClock(ms);
	}) as unknown as typeof delay);

	await maintainTrackerHost(options, ac.signal);

	expect(delay).toHaveBeenNthCalledWith(1, 60000, undefined, { signal: ac.signal });
	expect(rotateSupervisedLog).not.toHaveBeenCalled();
	recordState(
		'default-maintenance',
		'omitting maintenanceMs waits 60000 ms per tick',
		{ maintenanceMs: null, healthAtInHours: 1 },
		observedTrace()
	);
});
