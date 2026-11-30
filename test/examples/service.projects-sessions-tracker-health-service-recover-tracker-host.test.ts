import { mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeEach, test, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { recordExampleCases } from '../support/recordExampleCases';
import { recoverTrackerHost } from '../../src/services/projects-sessions/tracker-health-service/recoverTrackerHost';

const { request } = vi.hoisted(() => ({ request: vi.fn() }));
vi.mock('../../src/services/projects-sessions/tracker-health-service/trackerHealthApi', () => ({
	trackerHealthRequest: request
}));

const unitId = 'service.projects-sessions-tracker-health-service-recover-tracker-host';
const symbol = 'recoverTrackerHost';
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
const unanswered = 'the status call did not answer';

beforeEach(() => {
	request.mockReset();
});

/** A temp workspace with a seeded state file (a string is written raw) and fresh ports. */
function setup(seed?: unknown) {
	const dir = mkdtempSync(join(tmpdir(), 'tracker-recovery-'));
	const config = { database: join(dir, 't.db'), node: 'mac' } as never;
	const stateFile = join(dir, 'tracker-recovery.json');
	if (seed !== undefined) {
		writeFileSync(stateFile, typeof seed === 'string' ? seed : JSON.stringify(seed));
	}
	const restart = vi.fn().mockResolvedValue(true);
	return { config, stateFile, restart, ports: { now: () => NOW, restart } };
}

function readState(stateFile: string): Record<string, unknown> {
	return JSON.parse(readFileSync(stateFile, 'utf8')) as Record<string, unknown>;
}

function record(state: string, cases: Parameters<typeof recordExampleCases>[1]): void {
	recordExampleCases(
		{ unitId, symbol, state, evidence: 'examples-cases', file: `${state}.json` },
		cases
	);
}

/** Answers the status call with the given body and every other call with `{}`. */
function answerStatus(body: unknown): void {
	request.mockImplementation(async (_config: unknown, path: string) => {
		if (path === '/status') return body;
		return {};
	});
}

test('healthy: a healthy check resets the failure count', async () => {
	const { config, stateFile, restart, ports } = setup({ failures: 1, notes: [] });
	request.mockResolvedValue({});
	const result = await recoverTrackerHost(config, ports);
	expect(result).toEqual({ ok: true, restarted: false });
	expect(readState(stateFile)).toMatchObject({ failures: 0 });
	expect(request).toHaveBeenCalledTimes(1);
	expect(request).toHaveBeenCalledWith(config, '/status', undefined, 45000);
	expect(restart).not.toHaveBeenCalled();
	expect(statSync(stateFile).mode & 0o777).toBe(0o600);
	record('healthy', [{ name: 'healthy status resets count', input: '/status', output: result }]);
});

test('first-failure: one failure does not restart; a damaged state counts from zero', async () => {
	const { config, stateFile, restart, ports } = setup('{bad');
	request.mockRejectedValue(new Error('down'));
	const result = await recoverTrackerHost(config, ports);
	expect(result).toEqual({ ok: false, reason: unanswered, restarted: false });
	expect(readState(stateFile)).toEqual({ failures: 1, notes: [] });
	expect(restart).not.toHaveBeenCalled();
	record('first-failure', [
		{ name: 'damaged state counts from zero', input: '{bad', output: result }
	]);
});

test('second-restarts: the second unanswered check restarts and queues a note', async () => {
	const { config, stateFile, restart, ports } = setup({ failures: 1, notes: [] });
	request.mockRejectedValue(new Error('down'));
	const result = await recoverTrackerHost(config, ports);
	expect(result).toEqual({ ok: false, reason: unanswered, restarted: true });
	expect(readState(stateFile)).toEqual({
		failures: 0,
		restarted_at: NOW,
		notes: [
			`mac self-recovery restarted the Tracker service at 2026-01-01T00:00:00.000Z after 2 failed checks: ${unanswered}`
		]
	});
	expect(request).toHaveBeenCalledTimes(1);
	expect(restart).toHaveBeenCalledTimes(1);
	record('second-restarts', [{ name: 'second check restarts', input: '/status', output: result }]);
});

test('restart-gap: restarts are spaced by failure kind', async () => {
	const unansweredCase = setup({ failures: 5, restarted_at: NOW - 119_999, notes: [] });
	request.mockRejectedValue(new Error('down'));
	const early = await recoverTrackerHost(unansweredCase.config, unansweredCase.ports);
	expect(early.restarted).toBe(false);
	expect(unansweredCase.restart).not.toHaveBeenCalled();
	expect(readState(unansweredCase.stateFile)).toMatchObject({ failures: 6 });

	const dueCase = setup({ failures: 5, restarted_at: NOW - 120_000, notes: [] });
	request.mockRejectedValue(new Error('down'));
	const due = await recoverTrackerHost(dueCase.config, dueCase.ports);
	expect(due.restarted).toBe(true);

	const dispatchEarly = setup({ failures: 5, restarted_at: NOW - 899_999, notes: [] });
	answerStatus(stalled);
	const dispatchStill = await recoverTrackerHost(dispatchEarly.config, dispatchEarly.ports);
	expect(dispatchStill.restarted).toBe(false);

	const dispatchDue = setup({ failures: 5, restarted_at: NOW - 900_000, notes: [] });
	answerStatus(stalled);
	const dispatchNow = await recoverTrackerHost(dispatchDue.config, dispatchDue.ports);
	expect(dispatchNow.restarted).toBe(true);
	record('restart-gap', [
		{ name: 'unanswered inside 120 s stays put', input: 119_999, output: early.restarted },
		{ name: 'unanswered after 120 s restarts', input: 120_000, output: due.restarted },
		{ name: 'dispatch inside 900 s stays put', input: 899_999, output: dispatchStill.restarted },
		{ name: 'dispatch after 900 s restarts', input: 900_000, output: dispatchNow.restarted }
	]);
});

test('restart-refused: a refused restart keeps the count and records it', async () => {
	const { config, stateFile, restart, ports } = setup({ failures: 1, notes: [] });
	restart.mockResolvedValue(false);
	request.mockRejectedValue(new Error('down'));
	const result = await recoverTrackerHost(config, ports);
	expect(result).toEqual({ ok: false, reason: unanswered, restarted: false });
	const state = readState(stateFile);
	expect(state.failures).toBe(2);
	expect(state.restarted_at).toBeUndefined();
	expect(state.notes).toEqual([
		`mac self-recovery could not restart the Tracker service (restart command failed) at 2026-01-01T00:00:00.000Z after 2 failed checks: ${unanswered}`
	]);
	record('restart-refused', [
		{ name: 'refused restart keeps count', input: '/status', output: result }
	]);
});

test('send-notes: queued notes are sent once the service answers', async () => {
	const { config, stateFile, ports } = setup({ failures: 0, notes: ['n1', 'n2'] });
	request.mockImplementation(async (_config: unknown, path: string, body?: { text: string }) => {
		if (body?.text === 'n2') throw new Error('refused');
		return path === '/status' ? {} : {};
	});
	const result = await recoverTrackerHost(config, ports);
	expect(result).toEqual({ ok: true, restarted: false });
	expect(request).toHaveBeenNthCalledWith(2, config, '/items/thxahbtr5k/note', { text: 'n1' });
	expect(request).toHaveBeenNthCalledWith(3, config, '/items/thxahbtr5k/note', { text: 'n2' });
	expect(readState(stateFile)).toMatchObject({ notes: ['n2'] });
	record('send-notes', [
		{ name: 'first note sent, second kept', input: ['n1', 'n2'], output: ['n2'] }
	]);
});

test('dispatch-stall: a stalled dispatch is a failure after queued notes are sent', async () => {
	const { config, stateFile, restart, ports } = setup({ failures: 0, notes: ['n1'] });
	answerStatus(stalled);
	const result = await recoverTrackerHost(config, ports);
	expect(result).toEqual({
		ok: false,
		reason: 'launch dispatch has not completed a round-trip for 400 s (boom)',
		restarted: false
	});
	expect(readState(stateFile)).toEqual({ failures: 1, notes: [] });
	expect(restart).not.toHaveBeenCalled();
	record('dispatch-stall', [
		{ name: 'stalled dispatch counts as failure', input: stalled, output: result }
	]);
});

test('note-cap: only the 20 newest notes are kept', async () => {
	const notes = Array.from({ length: 20 }, (_, index) => `n${index}`);
	const { config, stateFile, ports } = setup({ failures: 1, notes });
	request.mockRejectedValue(new Error('down'));
	await recoverTrackerHost(config, ports);
	const kept = readState(stateFile).notes as string[];
	expect(kept).toHaveLength(20);
	expect(kept[0]).toBe('n1');
	expect(kept[19]?.startsWith('mac self-recovery restarted')).toBe(true);
	record('note-cap', [{ name: 'keeps 20 newest notes', input: 20, output: kept.length }]);
});
