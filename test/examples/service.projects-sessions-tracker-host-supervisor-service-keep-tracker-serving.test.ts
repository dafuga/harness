import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { setTimeout as delay } from 'node:timers/promises';
import { keepTrackerServing } from '../../src/services/projects-sessions/tracker-host-supervisor-service/keepTrackerServing';
import {
	appendingTrackerChild,
	supervisorLog
} from '../../src/services/projects-sessions/tracker-host-supervisor-service/appendingTrackerChild';
import { rotateSupervisedLog } from '../../src/services/projects-sessions/tracker-host-supervisor-service/rotateSupervisedLog';

vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/appendingTrackerChild',
	() => ({
		appendingTrackerChild: vi.fn(),
		supervisorLog: vi.fn()
	})
);
vi.mock(
	'../../src/services/projects-sessions/tracker-host-supervisor-service/rotateSupervisedLog',
	() => ({
		rotateSupervisedLog: vi.fn()
	})
);
vi.mock('node:timers/promises', () => ({ setTimeout: vi.fn() }));

const symbol = 'keepTrackerServing';
const baseOptions = {
	serve: ['fake-serve'],
	health: ['h'],
	log: '/fake/log',
	lockFile: '/fake/l',
	pidFile: '/fake/p'
};

let clock = 0;
let dateSpy: ReturnType<typeof vi.spyOn> | undefined;

beforeEach(() => {
	vi.resetAllMocks();
	clock = 0;
	vi.mocked(delay).mockImplementation(async () => undefined);
	dateSpy = vi.spyOn(Date, 'now').mockImplementation(() => clock);
});

afterEach(() => {
	dateSpy?.mockRestore();
});

function waits(): unknown[] {
	return vi.mocked(delay).mock.calls.map((call) => call[0]);
}

test('an aborted signal starts nothing', async () => {
	const ac = new AbortController();
	ac.abort();
	await expect(keepTrackerServing(baseOptions, ac.signal)).resolves.toBeUndefined();
	expect(rotateSupervisedLog).not.toHaveBeenCalled();
	expect(appendingTrackerChild).not.toHaveBeenCalled();
	expect(delay).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor-service-keep-tracker-serving',
			symbol,
			state: 'already-aborted',
			evidence: 'examples-cases',
			file: 'already-aborted.json'
		},
		[
			{
				name: 'aborted signal resolves without starting a child',
				input: { aborted: true },
				output: null
			}
		]
	);
});

test('abort while the child runs returns without logging a restart', async () => {
	const ac = new AbortController();
	vi.mocked(appendingTrackerChild).mockImplementationOnce(async () => {
		ac.abort();
		return 'SIGTERM';
	});
	await keepTrackerServing(baseOptions, ac.signal);
	expect(appendingTrackerChild).toHaveBeenCalledTimes(1);
	expect(appendingTrackerChild).toHaveBeenCalledWith(['fake-serve'], '/fake/log', ac.signal);
	expect(rotateSupervisedLog).toHaveBeenCalledTimes(1);
	expect(rotateSupervisedLog).toHaveBeenCalledWith(baseOptions);
	expect(supervisorLog).not.toHaveBeenCalled();
	expect(delay).not.toHaveBeenCalled();
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor-service-keep-tracker-serving',
			symbol,
			state: 'stop-during-child',
			evidence: 'examples-cases',
			file: 'stop-during-child.json'
		},
		[
			{
				name: 'abort during child returns without restart log',
				input: { serve: ['fake-serve'] },
				output: 'SIGTERM'
			}
		]
	);
});

test('quick failures double the wait up to the maximum', async () => {
	const ac = new AbortController();
	let calls = 0;
	vi.mocked(appendingTrackerChild).mockImplementation(async () => {
		calls += 1;
		if (calls === 5) ac.abort();
		return 'code 3';
	});
	const options = { ...baseOptions, backoff: { initialMs: 5, maxMs: 20, stableMs: 1000 } };
	await keepTrackerServing(options, ac.signal);
	expect(waits()).toEqual([5, 10, 20, 20]);
	expect(vi.mocked(delay).mock.calls[0]).toEqual([5, undefined, { signal: ac.signal }]);
	expect(vi.mocked(supervisorLog).mock.calls[0]).toEqual([
		'/fake/log',
		'tracker service exited (code 3); restarting in 5 ms'
	]);
	expect(rotateSupervisedLog).toHaveBeenCalledTimes(5);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor-service-keep-tracker-serving',
			symbol,
			state: 'backoff-doubles-to-max',
			evidence: 'examples-cases',
			file: 'backoff-doubles-to-max.json'
		},
		[{ name: 'quick failures wait 5, 10, 20, 20 ms', input: options, output: [5, 10, 20, 20] }]
	);
});

test('a child that stayed up for stableMs resets the wait', async () => {
	const ac = new AbortController();
	let calls = 0;
	vi.mocked(appendingTrackerChild).mockImplementation(async () => {
		calls += 1;
		if (calls === 3) clock += 1000;
		if (calls === 4) ac.abort();
		return 'code 1';
	});
	const options = { ...baseOptions, backoff: { initialMs: 5, maxMs: 80, stableMs: 1000 } };
	await keepTrackerServing(options, ac.signal);
	expect(waits()).toEqual([5, 10, 5]);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor-service-keep-tracker-serving',
			symbol,
			state: 'stable-run-resets',
			evidence: 'examples-cases',
			file: 'stable-run-resets.json'
		},
		[{ name: 'stable child run resets the wait to 5 ms', input: options, output: [5, 10, 5] }]
	);
});

test('defaults start at 1000 ms and cap at 60000 ms', async () => {
	const ac = new AbortController();
	let calls = 0;
	vi.mocked(appendingTrackerChild).mockImplementation(async () => {
		calls += 1;
		if (calls === 9) ac.abort();
		return 'code 1';
	});
	await keepTrackerServing(baseOptions, ac.signal);
	const expected = [1000, 2000, 4000, 8000, 16000, 32000, 60000, 60000];
	expect(waits()).toEqual(expected);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor-service-keep-tracker-serving',
			symbol,
			state: 'default-backoff',
			evidence: 'examples-cases',
			file: 'default-backoff.json'
		},
		[
			{
				name: 'default waits double from 1000 ms to 60000 ms',
				input: baseOptions,
				output: expected
			}
		]
	);
});

test('a rejected delay is ignored', async () => {
	const ac = new AbortController();
	vi.mocked(delay).mockImplementationOnce(async () => {
		ac.abort();
		throw new Error('aborted');
	});
	vi.mocked(appendingTrackerChild).mockResolvedValueOnce('code 1');
	await expect(keepTrackerServing(baseOptions, ac.signal)).resolves.toBeUndefined();
	expect(appendingTrackerChild).toHaveBeenCalledTimes(1);
	recordExampleCases(
		{
			unitId: 'service.projects-sessions-tracker-host-supervisor-service-keep-tracker-serving',
			symbol,
			state: 'delay-rejection-swallowed',
			evidence: 'examples-cases',
			file: 'delay-rejection-swallowed.json'
		},
		[
			{
				name: 'rejected delay resolves after one child run',
				input: { delay: 'rejects' },
				output: null
			}
		]
	);
});
