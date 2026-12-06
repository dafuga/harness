import { test, vi, beforeEach, afterEach } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { recoverTrackerHost } from '../../src/services/projects-sessions/tracker-health-service/recoverTrackerHost';
import { createTempDirectorySync } from '../support/temporary';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('../../src/services/projects-sessions/tracker-health-service/trackerHealthApi', () => ({
	trackerHealthRequest: request
}));

const unitId = 'service.projects-sessions-tracker-health-service-recover-tracker-host';
const noteRoute = '/items/thxahbtr5k/note';
const NOW = Date.parse('2026-01-01T00:00:00.000Z');
const stalled = {
	autolaunch: {
		enabled: true,
		computers: [
			{
				computer: 'mac',
				state: 'ok',
				last_tick_at: new Date(NOW - 400_000).toISOString(),
				last_error: 'boom'
			}
		]
	}
};
const directories: string[] = [];

beforeEach(() => request.mockReset());
afterEach(() => {
	for (const directory of directories.splice(0))
		rmSync(directory, { recursive: true, force: true });
});

/** A fresh state directory, optionally seeded with the state file (or raw damaged text). */
function setup(seed?: unknown) {
	const dir = createTempDirectorySync('tracker-recover-');
	directories.push(dir);
	const stateFile = join(dir, 'tracker-recovery.json');
	if (seed !== undefined)
		writeFileSync(stateFile, typeof seed === 'string' ? seed : JSON.stringify(seed));
	const config = { database: join(dir, 't.db'), node: 'mac' } as never;
	const restart = vi.fn().mockResolvedValue(true);
	return { config, stateFile, restart, ports: { now: () => NOW, restart } };
}

function readState(stateFile: string) {
	return JSON.parse(readFileSync(stateFile, 'utf8'));
}

/** Runs one check whose /status call answers healthy, answers stalled, or does not answer. */
async function checkOnce(seed: unknown, probe: 'stalled' | 'unanswered') {
	const env = setup(seed);
	if (probe === 'unanswered') request.mockRejectedValueOnce(new Error('no answer'));
	else request.mockResolvedValueOnce(stalled);
	const result = await recoverTrackerHost(env.config, env.ports);
	return { result, state: readState(env.stateFile), restart: env.restart };
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]) {
	const evidence = { unitId, symbol: 'recoverTrackerHost', state, evidence: 'examples-cases' };
	recordExampleCases({ ...evidence, file: `${state}.json` }, cases);
}

test('a healthy check resets the failure count', async () => {
	const env = setup({ failures: 1, notes: [] });
	request.mockResolvedValueOnce({});
	const result = await recoverTrackerHost(env.config, env.ports);

	expect(result).toEqual({ ok: true, restarted: false });
	expect(readState(env.stateFile).failures).toBe(0);
	expect(request).toHaveBeenCalledTimes(1);
	expect(request).toHaveBeenCalledWith(env.config, '/status', undefined, 45_000);
	expect(env.restart).not.toHaveBeenCalled();
	expect(statSync(env.stateFile).mode & 0o777).toBe(0o600);
	record('healthy', [
		{ name: 'healthy status resets failures', input: { seed: 1, probe: 'healthy' }, output: result }
	]);
});

test('one failure does not restart; a damaged state counts from zero', async () => {
	const env = setup('{bad');
	request.mockRejectedValueOnce(new Error('no answer'));
	const result = await recoverTrackerHost(env.config, env.ports);

	expect(result).toEqual({ ok: false, reason: 'the status call did not answer', restarted: false });
	expect(readState(env.stateFile)).toEqual({ failures: 1, notes: [] });
	expect(env.restart).not.toHaveBeenCalled();
	record('first-failure', [
		{ name: 'damaged state counts from zero', input: { seed: '{bad' }, output: result }
	]);
});

test('the second unanswered check restarts and queues a note', async () => {
	const env = setup({ failures: 1, notes: [] });
	request.mockRejectedValueOnce(new Error('no answer'));
	const result = await recoverTrackerHost(env.config, env.ports);
	const note =
		'mac self-recovery restarted the Tracker service at 2026-01-01T00:00:00.000Z after 2 failed checks: the status call did not answer';

	expect(result).toEqual({ ok: false, reason: 'the status call did not answer', restarted: true });
	expect(readState(env.stateFile)).toEqual({ failures: 0, restarted_at: NOW, notes: [note] });
	expect(request).toHaveBeenCalledTimes(1);
	record('second-restarts', [
		{ name: 'second unanswered check restarts', input: { seed: 1 }, output: result }
	]);
});

test('restarts are spaced by failure kind', async () => {
	const seeded = (restarted_at: number) => ({ failures: 5, restarted_at, notes: [] });
	const early = await checkOnce(seeded(NOW - 119_999), 'unanswered');
	const due = await checkOnce(seeded(NOW - 120_000), 'unanswered');
	const dispatchEarly = await checkOnce(seeded(NOW - 899_999), 'stalled');
	const dispatchDue = await checkOnce(seeded(NOW - 900_000), 'stalled');

	expect(early.restart).not.toHaveBeenCalled();
	expect(early.state.failures).toBe(6);
	expect(early.result.restarted).toBe(false);
	expect(due.result.restarted).toBe(true);
	expect(dispatchEarly.result.restarted).toBe(false);
	expect(dispatchDue.result.restarted).toBe(true);
	record('restart-gap', [
		{ name: 'unanswered gap is 120 s', input: { gap: 119_999 }, output: early.result.restarted },
		{
			name: 'dispatch gap is 900 s',
			input: { gap: 899_999 },
			output: dispatchEarly.result.restarted
		}
	]);
});

test('a refused restart keeps the count and records it', async () => {
	const env = setup({ failures: 1, notes: [] });
	env.restart.mockResolvedValueOnce(false);
	request.mockRejectedValueOnce(new Error('no answer'));
	const result = await recoverTrackerHost(env.config, env.ports);
	const note =
		'mac self-recovery could not restart the Tracker service (restart command failed) at 2026-01-01T00:00:00.000Z after 2 failed checks: the status call did not answer';

	expect(result.restarted).toBe(false);
	expect(readState(env.stateFile)).toEqual({ failures: 2, notes: [note] });
	record('restart-refused', [
		{ name: 'refused restart keeps count', input: { restart: false, seed: 1 }, output: result }
	]);
});

test('queued notes are sent once the service answers', async () => {
	const env = setup({ failures: 0, notes: ['n1', 'n2'] });
	request.mockResolvedValueOnce({});
	request.mockResolvedValueOnce({});
	request.mockRejectedValueOnce(new Error('down'));
	const result = await recoverTrackerHost(env.config, env.ports);

	expect(result).toEqual({ ok: true, restarted: false });
	expect(request).toHaveBeenNthCalledWith(2, env.config, noteRoute, { text: 'n1' });
	expect(request).toHaveBeenNthCalledWith(3, env.config, noteRoute, { text: 'n2' });
	expect(readState(env.stateFile).notes).toEqual(['n2']);
	record('send-notes', [
		{ name: 'first note sent, second kept', input: { notes: ['n1', 'n2'] }, output: result }
	]);
});

test('a stalled dispatch is a failure after queued notes are sent', async () => {
	const env = setup({ failures: 0, notes: ['n1'] });
	request.mockResolvedValueOnce(stalled);
	request.mockResolvedValueOnce({});
	const result = await recoverTrackerHost(env.config, env.ports);

	expect(result).toEqual({
		ok: false,
		reason: 'launch dispatch has not completed a round-trip for 400 s (boom)',
		restarted: false
	});
	expect(readState(env.stateFile)).toEqual({ failures: 1, notes: [] });
	record('dispatch-stall', [
		{ name: 'stalled dispatch counts as failure', input: { probe: 'stalled' }, output: result }
	]);
});

test('only the 20 newest notes are kept', async () => {
	const notes = Array.from({ length: 20 }, (_, index) => `n${index}`);
	const env = setup({ failures: 1, notes });
	request.mockRejectedValueOnce(new Error('no answer'));
	await recoverTrackerHost(env.config, env.ports);
	const state = readState(env.stateFile);

	expect(state.notes).toHaveLength(20);
	expect(state.notes[0]).toBe('n1');
	expect(state.notes.at(-1)).toMatch(/^mac self-recovery restarted/);
	record('note-cap', [
		{ name: 'queue keeps newest 20 notes', input: { queued: 20 }, output: state.notes.length }
	]);
});
