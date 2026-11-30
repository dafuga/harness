import { expect, test } from 'vitest';
import { trackerCrashResume } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCrashResume';
import { crashedRun } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerItemModelEvidence';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';

const node = 'daniel-primary-mbp';
const minute = 60_000;
const start = Date.parse('2026-11-30T02:00:00Z');
const lost = 'Managed tmux session disappeared';

function run(id: number, fields: Partial<TrackerRunReceipt> = {}): TrackerRunReceipt {
	const queued = start + id * 60 * minute;
	return {
		node,
		id,
		item_id: 'crashrun12',
		auto_token: 'token-' + id,
		attempt: 1,
		state: 'finished',
		cli: 'claude',
		model: 'claude-sonnet-5-5',
		rung: 'sonnet',
		outcome: 'abandoned',
		failure_reason: lost,
		queued_at: queued,
		started_at: queued,
		ended_at: queued + 30 * minute,
		...fields
	} as TrackerRunReceipt;
}

const note = (at: number, text: string) => ({ node, at: new Date(at).toISOString(), text });
const next = (id: number, source: TrackerRunReceipt['launch_source'] = 'recovery') =>
	({ node, id, cli: 'claude', launch_source: source }) as const;
const exited = (code: string) => ({
	outcome: 'failed' as const,
	failure_reason: 'session exited without tracker done' + code
});

test('a vanished or killed session is a crash unless it left a stop note or a launch error', () => {
	expect(crashedRun(run(1), [])).toBe(true);
	expect(crashedRun(run(1, exited(' (exit 137)')), [])).toBe(true);
	expect(crashedRun(run(1, exited('')), [])).toBe(true);
	expect(crashedRun(run(1, exited(' (exit 1): error: unknown model')), [])).toBe(false);
	expect(crashedRun(run(1, { started_at: null }), [])).toBe(false);
	expect(crashedRun(run(1, { outcome: 'done', failure_reason: null }), [])).toBe(false);
	expect(crashedRun(run(1, { outcome: 'blocked', failure_reason: 'waiting' }), [])).toBe(false);
	const during = run(1).started_at! + minute;
	for (const text of [
		'stopped: waiting on a key',
		'stopped: watchdog context handoff; resume from: x'
	])
		expect(crashedRun(run(1), [note(during, text)])).toBe(false);
	expect(crashedRun(run(1), [note(during, 'progress: tests pass')])).toBe(true);
	expect(crashedRun(run(1), [note(start, 'stopped: an earlier session')])).toBe(true);
});

test('the restart after a crash resumes exactly that attempt', () => {
	const key = JSON.stringify(['crashrun12', 'token-1', 1]);
	expect(trackerCrashResume([run(1)], next(2), [])).toEqual({ key });
	expect(trackerCrashResume([run(1)], next(2, 'due'), [])).toEqual({ key });
	const waiting = run(2, { started_at: null, outcome: 'abandoned', failure_reason: 'cancelled' });
	expect(trackerCrashResume([run(1), waiting], next(3), [])).toEqual({ key });
	const elsewhere = run(9, { node: 'harbor-mbp-2', outcome: 'done' });
	expect(trackerCrashResume([run(1), elsewhere], next(10), [])).toEqual({ key });
});

test('it starts fresh when resuming is not wanted or has already failed', () => {
	expect(trackerCrashResume([], next(1), [])).toBeUndefined();
	expect(trackerCrashResume([run(1)], next(2, 'manual'), [])).toBeUndefined();
	expect(trackerCrashResume([run(1)], { ...next(2), cli: 'codex' }, [])).toBeUndefined();
	const finished = run(2, { outcome: 'done', failure_reason: null });
	expect(trackerCrashResume([run(1), finished], next(3), [])).toBeUndefined();
	const refused = run(2, {
		started_at: null,
		outcome: 'rejected',
		failure_reason: 'Claude Code did not reach its composer on the target host.'
	});
	expect(trackerCrashResume([run(1), refused], next(3), [])).toBeUndefined();
	const quick = (id: number) => run(id, { ended_at: run(id).started_at! + 2 * minute });
	expect(trackerCrashResume([quick(1)], next(2), [])).toBeDefined();
	expect(trackerCrashResume([quick(1), quick(2)], next(3), [])).toBeUndefined();
	expect(trackerCrashResume([quick(1), run(2)], next(3), [])).toBeDefined();
});
