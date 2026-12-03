import { afterEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { setTimeout as delay } from 'node:timers/promises';
import { maintainTrackerHost } from '../../src/services/projects-sessions/tracker-host-supervisor-service/maintainTrackerHost';
import {
	appendingTrackerChild,
	supervisorLog
} from '../../src/services/projects-sessions/tracker-host-supervisor-service/appendingTrackerChild';
import { rotateSupervisedLog } from '../../src/services/projects-sessions/tracker-host-supervisor-service/rotateSupervisedLog';
import type { TrackerHostSupervisorOptions } from '../../src/services/projects-sessions/TrackerHostSupervisorService.types';
import type { Clock } from './service.projects-sessions-tracker-host-supervisor-service-maintain-tracker-host.test.types';

vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/appendingTrackerChild',
	() => ({ appendingTrackerChild: vi.fn(), supervisorLog: vi.fn() })
);
vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/rotateSupervisedLog',
	() => ({ rotateSupervisedLog: vi.fn() })
);
vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn() }));

const unitId = 'service.projects-sessions-tracker-host-supervisor-service-maintain-tracker-host';
const symbol = 'maintainTrackerHost';

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

/** Reset every collaborator and tie Date.now and the wait to one fake clock. */
function setup(clock: Clock): { ac: AbortController; options: TrackerHostSupervisorOptions } {
	vi.spyOn(Date, 'now').mockImplementation(() => clock.now);
	vi.mocked(delay)
		.mockReset()
		.mockImplementation((async (ms: number) => {
			clock.now += ms;
		}) as never);
	vi.mocked(appendingTrackerChild).mockReset().mockResolvedValue('code 0');
	vi.mocked(supervisorLog).mockReset();
	vi.mocked(rotateSupervisedLog).mockReset();
	const options: TrackerHostSupervisorOptions = {
		serve: ['s'],
		health: ['fake-health'],
		log: '/fake/log',
		lockFile: '/l',
		pidFile: '/p',
		nextHealthAt: vi.fn((now: number, first: boolean) => (first ? 250 : now + 10000))
	};
	return { ac: new AbortController(), options };
}

afterEach(() => {
	vi.restoreAllMocks();
});

test('runs-health-when-due: rotates every tick and runs health once due', async () => {
	const clock: Clock = { now: 0 };
	const { ac, options } = setup(clock);
	options.maintenanceMs = 100;
	vi.mocked(supervisorLog).mockImplementation(() => ac.abort());
	await maintainTrackerHost(options, ac.signal);
	expect(vi.mocked(delay).mock.calls.map(([ms]) => ms)).toEqual([100, 100, 50]);
	expect(rotateSupervisedLog).toHaveBeenCalledTimes(3);
	expect(rotateSupervisedLog).toHaveBeenCalledWith(options);
	expect(appendingTrackerChild).toHaveBeenCalledTimes(1);
	const [health, log, signal] = vi.mocked(appendingTrackerChild).mock.calls[0];
	expect(health).toEqual(['fake-health']);
	expect(log).toBe('/fake/log');
	expect(signal).toBeInstanceOf(AbortSignal);
	expect(signal).not.toBe(ac.signal);
	expect(signal.aborted).toBe(true);
	expect(supervisorLog).toHaveBeenCalledWith('/fake/log', 'health check finished (code 0)');
	record('runs-health-when-due', [
		{ name: 'waits before each rotation', input: { maintenanceMs: 100 }, output: [100, 100, 50] },
		{ name: 'rotates on every tick', input: { ticks: 3 }, output: 3 },
		{ name: 'health runs once when due', input: { due: 250 }, output: 'code 0' }
	]);
});

test('reschedules: after a health run the next time comes from nextHealthAt(now, false)', async () => {
	const clock: Clock = { now: 0 };
	const { ac, options } = setup(clock);
	options.maintenanceMs = 100;
	const nextAt = vi.fn((now: number, first: boolean) => (first ? 100 : now + 200));
	options.nextHealthAt = nextAt;
	let logs = 0;
	vi.mocked(supervisorLog).mockImplementation(() => {
		logs += 1;
		if (logs === 2) ac.abort();
	});
	await maintainTrackerHost(options, ac.signal);
	expect(nextAt.mock.calls).toEqual([
		[0, true],
		[100, false],
		[300, false]
	]);
	expect(appendingTrackerChild).toHaveBeenCalledTimes(2);
	expect(vi.mocked(delay).mock.calls.map(([ms]) => ms)).toEqual([100, 100, 100]);
	record('reschedules', [
		{ name: 'first due comes from the first call', input: { now: 0, first: true }, output: 100 },
		{ name: 'next due follows a health run', input: { now: 100, first: false }, output: 300 },
		{
			name: 'due is recomputed after the second log',
			input: { now: 300, first: false },
			output: 500
		}
	]);
});

test('abort-during-wait: abort during the wait returns before rotating', async () => {
	const clock: Clock = { now: 0 };
	const { ac, options } = setup(clock);
	options.maintenanceMs = 100;
	vi.mocked(delay).mockImplementation(async () => {
		ac.abort();
		throw new Error('aborted');
	});
	await maintainTrackerHost(options, ac.signal);
	expect(delay).toHaveBeenCalledTimes(1);
	expect(rotateSupervisedLog).not.toHaveBeenCalled();
	expect(appendingTrackerChild).not.toHaveBeenCalled();
	record('abort-during-wait', [
		{ name: 'wait is interrupted by abort', input: { maintenanceMs: 100 }, output: null },
		{ name: 'no rotation after abort', input: { aborted: true }, output: 0 },
		{ name: 'no health run after abort', input: { aborted: true }, output: 0 }
	]);
});

test('minimum-wait: a due time in the past waits 1 ms', async () => {
	const clock: Clock = { now: 1000 };
	const { ac, options } = setup(clock);
	options.maintenanceMs = 100;
	options.nextHealthAt = vi.fn((_now: number, first: boolean) => (first ? 500 : 999999));
	vi.mocked(supervisorLog).mockImplementation(() => ac.abort());
	await maintainTrackerHost(options, ac.signal);
	expect(delay).toHaveBeenNthCalledWith(1, 1, undefined, { signal: ac.signal });
	record('minimum-wait', [
		{ name: 'past due waits the 1 ms floor', input: { now: 1000, due: 500 }, output: 1 }
	]);
});

test('default-maintenance: the default maintenance interval is 60000 ms', async () => {
	const clock: Clock = { now: 0 };
	const { ac, options } = setup(clock);
	options.nextHealthAt = vi.fn((now: number) => now + 3600000);
	vi.mocked(delay).mockImplementation(async () => {
		ac.abort();
		throw new Error('aborted');
	});
	await maintainTrackerHost(options, ac.signal);
	expect(vi.mocked(delay).mock.calls[0][0]).toBe(60000);
	record('default-maintenance', [
		{ name: 'omitted interval defaults to 60000 ms', input: { maintenanceMs: null }, output: 60000 }
	]);
});
