import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { keepTrackerServing } from '../../src/services/projects-sessions/tracker-host-supervisor-service/keepTrackerServing';
import {
	appendingTrackerChild,
	supervisorLog
} from '../../src/services/projects-sessions/tracker-host-supervisor-service/appendingTrackerChild';
import { rotateSupervisedLog } from '../../src/services/projects-sessions/tracker-host-supervisor-service/rotateSupervisedLog';
import { setTimeout as delay } from 'node:timers/promises';
import type { TrackerHostSupervisorOptions } from '../../src/services/projects-sessions/TrackerHostSupervisorService.types';

vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/appendingTrackerChild',
	() => ({ appendingTrackerChild: vi.fn(), supervisorLog: vi.fn() })
);
vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/rotateSupervisedLog',
	() => ({ rotateSupervisedLog: vi.fn() })
);
vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn(async () => {}) }));

const unitId = 'service.projects-sessions-tracker-host-supervisor-service-keep-tracker-serving';
const symbol = 'keepTrackerServing';

const baseOptions: TrackerHostSupervisorOptions = {
	serve: ['fake-serve'],
	health: ['h'],
	log: '/fake/log',
	lockFile: '/fake/l',
	pidFile: '/fake/p'
};

let clock = 0;

function makeOptions(
	extra: Partial<TrackerHostSupervisorOptions> = {}
): TrackerHostSupervisorOptions {
	return { ...baseOptions, ...extra };
}

function delayMs(): unknown[] {
	return vi.mocked(delay).mock.calls.map((call) => call[0]);
}

function observedCalls() {
	return {
		rotations: vi.mocked(rotateSupervisedLog).mock.calls.length,
		children: vi.mocked(appendingTrackerChild).mock.calls.length,
		delays: vi.mocked(delay).mock.calls.length
	};
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

beforeEach(() => {
	clock = 0;
	vi.mocked(appendingTrackerChild).mockReset();
	vi.mocked(supervisorLog).mockReset();
	vi.mocked(rotateSupervisedLog).mockReset();
	vi.mocked(delay).mockReset();
	vi.mocked(delay).mockImplementation(async () => {});
	vi.spyOn(Date, 'now').mockImplementation(() => clock);
});

afterEach(() => {
	vi.restoreAllMocks();
});

test('already-aborted: an aborted signal starts nothing', async () => {
	const ac = new AbortController();
	ac.abort();
	const result = await keepTrackerServing(makeOptions(), ac.signal);
	expect(result).toBeUndefined();
	expect(rotateSupervisedLog).not.toHaveBeenCalled();
	expect(appendingTrackerChild).not.toHaveBeenCalled();
	expect(delay).not.toHaveBeenCalled();
	record('already-aborted', [
		{ name: 'aborted signal resolves', input: { aborted: true }, output: null },
		{
			name: 'observed calls stay zero',
			input: { aborted: true },
			output: observedCalls()
		}
	]);
});

test('stop-during-child: abort while the child runs logs no restart', async () => {
	const ac = new AbortController();
	const options = makeOptions();
	vi.mocked(appendingTrackerChild).mockImplementation(async () => {
		ac.abort();
		return 'SIGTERM';
	});
	const result = await keepTrackerServing(options, ac.signal);
	expect(result).toBeUndefined();
	expect(appendingTrackerChild).toHaveBeenCalledTimes(1);
	expect(appendingTrackerChild).toHaveBeenCalledWith(options.serve, '/fake/log', ac.signal);
	expect(rotateSupervisedLog).toHaveBeenCalledTimes(1);
	expect(rotateSupervisedLog).toHaveBeenCalledWith(options);
	expect(supervisorLog).not.toHaveBeenCalled();
	expect(delay).not.toHaveBeenCalled();
	record('stop-during-child', [
		{ name: 'child runs once with serve command', input: { outcome: 'SIGTERM' }, output: 1 },
		{ name: 'no restart log written', input: { outcome: 'SIGTERM' }, output: observedCalls() }
	]);
});

test('backoff-doubles-to-max: quick failures double the wait up to the maximum', async () => {
	const ac = new AbortController();
	let calls = 0;
	vi.mocked(appendingTrackerChild).mockImplementation(async () => {
		calls += 1;
		if (calls === 5) ac.abort();
		return 'code 3';
	});
	const options = makeOptions({ backoff: { initialMs: 5, maxMs: 20, stableMs: 1000 } });
	await keepTrackerServing(options, ac.signal);
	expect(delayMs()).toEqual([5, 10, 20, 20]);
	for (const call of vi.mocked(delay).mock.calls) {
		expect(call.slice(1)).toEqual([undefined, { signal: ac.signal }]);
	}
	expect(supervisorLog).toHaveBeenNthCalledWith(
		1,
		'/fake/log',
		'tracker service exited (code 3); restarting in 5 ms'
	);
	expect(rotateSupervisedLog).toHaveBeenCalledTimes(5);
	record('backoff-doubles-to-max', [
		{
			name: 'restart waits double to maximum',
			input: { initialMs: 5, maxMs: 20, stableMs: 1000, exitCode: 3 },
			output: delayMs()
		},
		{
			name: 'first restart log',
			input: { exitCode: 3 },
			output: 'tracker service exited (code 3); restarting in 5 ms'
		},
		{ name: 'rotations per child run', input: { childRuns: 5 }, output: 5 }
	]);
});

test('stable-run-resets: a child that stayed up for stableMs resets the wait', async () => {
	const ac = new AbortController();
	let calls = 0;
	vi.mocked(appendingTrackerChild).mockImplementation(async () => {
		calls += 1;
		if (calls === 3) clock += 1000;
		if (calls === 4) ac.abort();
		return 'code 1';
	});
	const options = makeOptions({ backoff: { initialMs: 5, maxMs: 80, stableMs: 1000 } });
	await keepTrackerServing(options, ac.signal);
	expect(delayMs()).toEqual([5, 10, 5]);
	record('stable-run-resets', [
		{
			name: 'waits after quick, quick, stable runs',
			input: { stableMs: 1000, stableRunAt: 3 },
			output: delayMs()
		},
		{ name: 'child runs before abort', input: { abortAt: 4 }, output: 4 }
	]);
});

test('default-backoff: defaults start at 1000 ms and cap at 60000 ms', async () => {
	const ac = new AbortController();
	let calls = 0;
	vi.mocked(appendingTrackerChild).mockImplementation(async () => {
		calls += 1;
		if (calls === 9) ac.abort();
		return 'code 1';
	});
	await keepTrackerServing(makeOptions(), ac.signal);
	expect(delayMs()).toEqual([1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000]);
	record('default-backoff', [
		{
			name: 'default waits double then cap',
			input: { backoff: 'default', clock: 0, abortAt: 9 },
			output: delayMs()
		}
	]);
});

test('delay-rejection-swallowed: a rejected delay is ignored', async () => {
	const ac = new AbortController();
	vi.mocked(delay).mockImplementation(async () => {
		ac.abort();
		throw new Error('aborted');
	});
	vi.mocked(appendingTrackerChild).mockResolvedValue('code 1');
	const result = await keepTrackerServing(makeOptions(), ac.signal);
	expect(result).toBeUndefined();
	expect(appendingTrackerChild).toHaveBeenCalledTimes(1);
	expect(delayMs()).toEqual([1000]);
	record('delay-rejection-swallowed', [
		{ name: 'resolves after one child run', input: { delayError: 'aborted' }, output: null },
		{ name: 'child runs once', input: { delayError: 'aborted' }, output: 1 }
	]);
});
