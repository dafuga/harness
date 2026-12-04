import { spawn } from 'node:child_process';
import { EventEmitter } from 'node:events';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import {
	appendingTrackerChild,
	supervisorLog
} from '../../src/services/projects-sessions/tracker-host-supervisor-service/appendingTrackerChild';
import type { FakeChild } from './service.projects-sessions-tracker-host-supervisor-service-appending-tracker-child.test.types';
import { createTempDirectorySync } from '../support/temporary';

vi.mock('node:child_process', () => ({ spawn: vi.fn() }));

const spawnMock = vi.mocked(spawn);
const symbol = 'appendingTrackerChild';
const unitId = 'service.projects-sessions-tracker-host-supervisor-service-appending-tracker-child';

function fakeChild(): FakeChild {
	return Object.assign(new EventEmitter(), { kill: vi.fn() });
}

function startChild(child: FakeChild) {
	spawnMock.mockReturnValue(child as never);
	const log = join(createTempDirectorySync('tracker-child-'), 'supervise.log');
	const controller = new AbortController();
	const promise = appendingTrackerChild(['/fake/bin', 'a', 'b'], log, controller.signal);
	return { log, controller, promise };
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

beforeEach(() => {
	spawnMock.mockReset();
});

afterEach(() => {
	vi.useRealTimers();
});

test('exit-code', async () => {
	const child = fakeChild();
	const { log, promise } = startChild(child);
	const [, , options] = spawnMock.mock.calls[0] as unknown as [
		string,
		string[],
		{ stdio: unknown[] }
	];
	const fd = options.stdio[1];
	expect(typeof fd).toBe('number');
	expect(spawnMock).toHaveBeenCalledWith('/fake/bin', ['a', 'b'], { stdio: ['ignore', fd, fd] });
	child.emit('exit', 3, null);
	await expect(promise).resolves.toBe('code 3');
	expect(existsSync(log)).toBe(true);
	record('exit-code', [{ name: 'exit code 3 resolves', input: { exitCode: 3 }, output: 'code 3' }]);
});

test('exit-signal', async () => {
	const child = fakeChild();
	const { promise } = startChild(child);
	child.emit('exit', null, 'SIGTERM');
	await expect(promise).resolves.toBe('SIGTERM');
	record('exit-signal', [
		{ name: 'killing signal resolves as its name', input: { signal: 'SIGTERM' }, output: 'SIGTERM' }
	]);
});

test('spawn-error', async () => {
	const child = fakeChild();
	const { promise } = startChild(child);
	child.emit('error', new Error('ENOENT'));
	await expect(promise).resolves.toBe('could not start');
	record('spawn-error', [
		{ name: 'start error resolves', input: { error: 'ENOENT' }, output: 'could not start' }
	]);
});

test('abort-then-force', async () => {
	vi.useFakeTimers();
	const child = fakeChild();
	const { controller, promise } = startChild(child);
	controller.abort();
	expect(child.kill.mock.calls).toEqual([['SIGTERM']]);
	vi.advanceTimersByTime(29_999);
	expect(child.kill).toHaveBeenCalledTimes(1);
	vi.advanceTimersByTime(1);
	expect(child.kill.mock.calls).toEqual([['SIGTERM'], ['SIGKILL']]);
	child.emit('exit', null, 'SIGKILL');
	await expect(promise).resolves.toBe('SIGKILL');
	record('abort-then-force', [
		{ name: 'abort sends SIGTERM', input: { abort: true }, output: 'SIGTERM' },
		{ name: 'SIGKILL after 30 seconds', input: { elapsedMs: 30_000 }, output: 'SIGKILL' }
	]);
});

test('exit-cancels-force', async () => {
	vi.useFakeTimers();
	const child = fakeChild();
	const { controller, promise } = startChild(child);
	controller.abort();
	child.emit('exit', 0, null);
	await expect(promise).resolves.toBe('code 0');
	vi.advanceTimersByTime(60_000);
	expect(child.kill).toHaveBeenCalledTimes(1);
	expect(child.kill).toHaveBeenCalledWith('SIGTERM');
	record('exit-cancels-force', [
		{ name: 'exit after abort cancels forced kill', input: { abort: true }, output: 'code 0' }
	]);
});

test('already-aborted', async () => {
	vi.useFakeTimers();
	const child = fakeChild();
	spawnMock.mockReturnValue(child as never);
	const log = join(createTempDirectorySync('tracker-child-'), 'supervise.log');
	const promise = appendingTrackerChild(['/fake/bin'], log, AbortSignal.abort());
	expect(child.kill).toHaveBeenCalledWith('SIGTERM');
	child.emit('exit', null, 'SIGTERM');
	await expect(promise).resolves.toBe('SIGTERM');
	record('already-aborted', [
		{ name: 'pre-aborted signal stops child at once', input: { aborted: true }, output: 'SIGTERM' }
	]);
});

test('listener-removed', async () => {
	const child = fakeChild();
	const { controller, promise } = startChild(child);
	child.emit('exit', 0, null);
	await expect(promise).resolves.toBe('code 0');
	controller.abort();
	expect(child.kill).not.toHaveBeenCalled();
	record('listener-removed', [
		{ name: 'abort after exit does nothing', input: { abortAfterExit: true }, output: null }
	]);
});

test('supervisor-log-line', () => {
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-01-02T03:04:05.000Z'));
	const log = join(createTempDirectorySync('tracker-child-'), 'supervise.log');
	supervisorLog(log, 'one');
	supervisorLog(log, 'two');
	expect(readFileSync(log, 'utf8')).toBe(
		'2026-01-02T03:04:05.000Z [supervise] one\n2026-01-02T03:04:05.000Z [supervise] two\n'
	);
	expect(statSync(log).mode & 0o077).toBe(0);
	record('supervisor-log-line', [
		{ name: 'appends timestamped private lines', input: { messages: ['one', 'two'] }, output: null }
	]);
});
