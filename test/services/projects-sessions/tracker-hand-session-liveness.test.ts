import { afterEach, test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import type { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import type { WatchdogScan } from '../../../src/services/projects-sessions/WatchdogPaneService.types';
import { queueIdleWork } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerQueueIdleWork';
import {
	handFixture,
	itemId,
	minute,
	start
} from '../../support/trackerHandSessionLivenessFixture';

const open: ReturnType<typeof handFixture>[] = [];
const fixtureFor = (...input: Parameters<typeof handFixture>) => {
	const fixture = handFixture(...input);
	open.push(fixture);
	return fixture;
};
afterEach(() => open.splice(0).forEach(({ database }) => database.close()));

const started = 'Session started by hand on harbor-mbp-2.';
const iso = (minutes: number) => new Date(start + minutes * minute).toISOString();

test.each([
	'CoS: still waiting on the review.',
	'Area claim on dafuga/harness by abc123def4 (harbor-mbp-2): src/a.ts',
	'watchdog recovery: Tracker relaunch is waiting.'
])('a repeated "%s" does not keep a silent hand session live', async (text) => {
	const fixture = fixtureFor();
	fixture.note(started);
	for (const minutes of [29, 58, 87]) {
		fixture.at(minutes);
		fixture.note(text);
	}
	expect(fixture.issues()).toContainEqual(
		expect.objectContaining({ kind: 'manual-liveness-unknown', recover: false })
	);
});

test('heartbeats keep a hand session live and silence never launches a second copy', async () => {
	const fixture = fixtureFor();
	fixture.note(started);
	fixture.at(29);
	fixture.note('session heartbeat: running tests');
	fixture.at(58);
	expect(fixture.issues()).toEqual([]);
	for (const minutes of [61, 200, 2000]) {
		fixture.at(minutes);
		await fixture.tick();
	}
	expect(fixture.launch).not.toHaveBeenCalled();
	expect(fixture.status()).toBe('in_progress');
});

test('idle work is not queued for a quiet hand session, and is after it stops', async () => {
	const fixture = fixtureFor();
	fixture.note(started);
	const request = vi.fn(async () => ({ status: 'held' as const, reason: 'fixture' }));
	const idle = (minutes: number) => {
		fixture.at(minutes);
		return queueIdleWork(
			fixture.store,
			{
				rows: fixture.items.list(),
				snapshot: { panes: [], now: fixture.now() } as unknown as WatchdogScan,
				dispatch: { request } as unknown as TrackerDispatcherService,
				minutes: 30
			},
			new AbortController().signal
		);
	};
	await idle(90);
	expect(request).not.toHaveBeenCalled();
	fixture.note('stopped: closed; resume from: the branch');
	await idle(180);
	expect(request).toHaveBeenCalledOnce();
});

test.each([
	['start', { start: iso(600) }],
	['parked_until', { parked_until: iso(600) }]
])('a future %s is a wait that ends in recovery, not a block', async (_name, gate) => {
	const fixture = fixtureFor(gate);
	fixture.at(60);
	await fixture.tick();
	expect(fixture.status()).toBe('in_progress');
	expect(fixture.launch).not.toHaveBeenCalled();
	fixture.at(601);
	await fixture.tick();
	expect(fixture.launch).toHaveBeenCalledOnce();
});

test('moving a due date to now ends the scheduled wait on the next pass', async () => {
	const fixture = fixtureFor({ due: iso(6000) });
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).not.toHaveBeenCalled();
	fixture.note('due moved', { due: iso(60) });
	fixture.at(75);
	await fixture.tick();
	expect(fixture.launch).toHaveBeenCalledOnce();
});

test.each(['2027-13-01', 'TBD'])(
	'the unreadable due date %s is reported once and launches nothing',
	async (due) => {
		const fixture = fixtureFor({ due });
		for (const minutes of [60, 61, 62, 120]) {
			fixture.at(minutes);
			await fixture.tick();
		}
		expect(fixture.launch).not.toHaveBeenCalled();
		expect(fixture.status()).toBe('blocked');
		expect(fixture.items.getStored(itemId).blocked_reason).toContain(`"${due}" cannot be read`);
	}
);

function seedRun(
	fixture: ReturnType<typeof handFixture>,
	state: 'finished' | 'queued',
	startedAt: number | null
) {
	fixture.database
		.prepare(
			`INSERT INTO runs (item_id, tmux, cli, rung, model, effort, state, outcome, queued_at, started_at, ended_at, auto_token, attempt)
			VALUES (?, 'auto-abc123-r1', 'claude', 'sonnet', 'claude-sonnet-5-6', 'medium', ?, ?, ?, ?, ?, 'old', 1)`
		)
		.run(
			itemId,
			state,
			state === 'finished' ? 'failed' : null,
			start,
			startedAt,
			state === 'finished' ? start + minute : null
		);
}

test('a started managed run that crashed continues before the due date', async () => {
	const fixture = fixtureFor({ due: iso(6000) });
	seedRun(fixture, 'finished', start);
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).toHaveBeenCalledOnce();
});

test('a hand-launch note does not hide a stuck managed launch', () => {
	const fixture = fixtureFor({ auto: 'old', launch_source: 'recovery' });
	seedRun(fixture, 'queued', start);
	fixture.note('Manually launched Codex session per Daniel.');
	fixture.at(31);
	fixture.note('session heartbeat: working');
	expect(fixture.issues()).toContainEqual(expect.objectContaining({ kind: 'launch-stuck' }));
});
