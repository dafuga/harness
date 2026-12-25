import { afterEach, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { trackerSessionHealth } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealth';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import {
	handFixture,
	host,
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

const started = `Session started by hand on ${host}.`;
const alerts = (fixture: ReturnType<typeof handFixture>) =>
	Object.keys(JSON.parse(fixture.store.getMeta('watchdog_alerts') ?? '{}'));

/** A finished, failed managed run on this computer. */
function seedRun(
	fixture: ReturnType<typeof handFixture>,
	{ model = 'claude-sonnet-5-6', begun = start, ended = start + minute } = {}
) {
	fixture.database
		.prepare(
			`INSERT INTO runs (item_id, tmux, cli, rung, model, effort, state, outcome, queued_at, started_at, ended_at, auto_token, attempt)
			VALUES (?, 'auto-abc123-r1', 'claude', 'sonnet', ?, 'medium', 'finished', 'failed', ?, ?, ?, 'old', 1)`
		)
		.run(itemId, model, begun, begun, ended);
}

test('an ordinary note about a manual launch never revives a stopped session', async () => {
	const fixture = fixtureFor();
	fixture.note(started);
	fixture.at(1);
	fixture.note('stopped: closed; resume from: main');
	fixture.at(2);
	fixture.note('Investigated why the manually launched session hit OOM');
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).toHaveBeenCalledOnce();
});

test.each([[[]], [['stopped: closed; resume from: main']]])(
	'an explicit launch that no run served recovers after notes %j',
	async (notes) => {
		const fixture = fixtureFor({ launch_source: 'manual' });
		for (const text of notes) fixture.note(text);
		fixture.at(60);
		await fixture.tick();
		expect(fixture.launch).toHaveBeenCalledOnce();
	}
);

test('a heartbeat written while a run was active ends with that run', async () => {
	const fixture = fixtureFor();
	seedRun(fixture, { begun: start + minute, ended: start + 10 * minute });
	fixture.at(5);
	fixture.note('session heartbeat: working');
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).toHaveBeenCalledOnce();
});

async function startByHand(fixture: ReturnType<typeof handFixture>) {
	const api = new TrackerLocalApiService(fixture.store, fixture.items, {
		runs: new TrackerRunReadRepository(fixture.database, host)
	});
	const url = `http://127.0.0.1:7700/items/${itemId}/start`;
	expect((await api.handle(new Request(url, { method: 'POST', body: '{}' }))).status).toBe(200);
	return fixture.items.getStored(itemId);
}

test('a hand start beside a run on another computer records no hand signal', async () => {
	const fixture = fixtureFor();
	fixture.database
		.prepare(
			`INSERT INTO remote_runs (node, id, item_id, tmux, cli, rung, model, effort, state, queued_at, started_at, attempt)
			VALUES ('dcnuc3', 1, ?, 'auto-abc123-r1', 'claude', 'sonnet', 'claude-sonnet-5-6', 'medium', 'running', ?, ?, 1)`
		)
		.run(itemId, start, start);
	expect((await startByHand(fixture)).notes_log).toEqual([]);
});

test('a hand start withdraws a launch that no run has taken yet', async () => {
	const fixture = fixtureFor({ status: 'open', auto: 'pending', launch_source: 'manual' });
	const item = await startByHand(fixture);
	expect(item).toMatchObject({ status: 'in_progress', auto: null, launch_source: null });
	expect(item.notes_log.map(({ text }) => text)).toEqual([started]);
});

test('the alert names the computer the hand session started on', () => {
	const fixture = fixtureFor({ computer: 'daniel-primary-mbp' });
	fixture.note(started);
	fixture.at(60);
	expect(fixture.issues()).toContainEqual(
		expect.objectContaining({ reason: expect.stringContaining(`check the session on ${host}`) })
	);
});

test('a signal dated far ahead of this clock is unknown, not live', () => {
	const fixture = fixtureFor();
	fixture.at(600);
	fixture.note('session heartbeat: working');
	fixture.at(30);
	expect(fixture.issues()).toContainEqual(
		expect.objectContaining({
			kind: 'manual-liveness-unknown',
			recover: false,
			reason: expect.stringContaining('ahead of this computer')
		})
	);
});

test.each([
	['parked_until', 'TBD'],
	['parked_until', '2027-02-30T10:00:00.000Z'],
	['start', '2027-02-30'],
	['start', ' 2027-02-30'],
	['due', '2027-04-31']
])('the unreadable %s date %s is reported and launches nothing', async (field, value) => {
	const fixture = fixtureFor({ [field]: value });
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).not.toHaveBeenCalled();
	expect(fixture.items.getStored(itemId).blocked_reason).toContain(`"${value}" cannot be read`);
});

test('unknown liveness is told once, launches nothing, and a heartbeat closes it', async () => {
	const fixture = fixtureFor();
	fixture.note(started);
	for (const minutes of [60, 61, 90, 120]) {
		fixture.at(minutes);
		await fixture.tick();
	}
	expect(fixture.launch).not.toHaveBeenCalled();
	expect(fixture.status()).toBe('in_progress');
	const told = fixture.items
		.getStored(itemId)
		.notes_log.filter(({ text }) => text.startsWith('watchdog manual-liveness-unknown:'));
	expect(told).toHaveLength(1);
	expect(told[0].text).toContain('session heartbeat:');
	expect(alerts(fixture)).toEqual([`${itemId}:manual-liveness-unknown`]);
	fixture.note('session heartbeat: still alive');
	await fixture.tick();
	expect(alerts(fixture)).toEqual([]);
});

test('a recovery notice for started work does not defer its next check to the due date', async () => {
	const fixture = fixtureFor({ due: new Date(start + 6000 * minute).toISOString() });
	seedRun(fixture, { model: 'unknown' });
	fixture.at(60);
	await fixture.tick();
	const stored = fixture.store.getMeta('watchdog_alerts') ?? '';
	expect(stored).toContain('no verified model');
	expect(stored).toContain('Next eligible check: on the next watchdog pass');
});

test.each([
	['started work, without the due date it ignores', true],
	['an item with no future gate', false]
])('a refused "not due" submission is reported once for %s', async (_name, started) => {
	const due = new Date(start + 6000 * minute).toISOString();
	const fixture = fixtureFor(started ? { due } : {});
	if (started) seedRun(fixture);
	const launch = fixture.launch.mockResolvedValue({
		status: 'held',
		reason: 'item is not due'
	} as never);
	for (const minutes of [60, 62, 64]) {
		fixture.at(minutes);
		await fixture.tick();
	}
	expect(launch).toHaveBeenCalledTimes(3);
	const told = fixture.items
		.getStored(itemId)
		.notes_log.filter(({ text }) => text.startsWith('watchdog recovery:'));
	expect(told.map(({ text }) => text)).toEqual([
		'watchdog recovery: Tracker relaunch is waiting for the dispatcher to accept the item schedule; next check on the next watchdog pass.'
	]);
});

test('an unassigned item with no recorded host says its computer is unknown', () => {
	const fixture = fixtureFor({ computer: null });
	fixture.note('session heartbeat: working');
	fixture.database.prepare('UPDATE items SET created_by = NULL').run();
	fixture.at(60);
	const issues = trackerSessionHealth({
		panes: [],
		now: fixture.now(),
		host: 'daniel-primary-mbp',
		reportUnassigned: true,
		items: fixture.items.list(),
		runs: () => [],
		scheduleAt: () => start,
		linkedItems: () => []
	});
	expect(issues).toHaveLength(1);
	expect(issues[0].reason).toContain('its computer is not recorded');
	expect(issues[0].reason).not.toContain('session on daniel-primary-mbp');
});

test('a note that only mentions a launch never moves the alert to another computer', () => {
	const fixture = fixtureFor();
	fixture.note(started);
	fixture.note('Investigated why the manually launched session on dcnuc3 hit OOM');
	fixture.at(60);
	expect(fixture.issues()).toContainEqual(
		expect.objectContaining({ reason: expect.stringContaining(`check the session on ${host}`) })
	);
});

// Words alone cannot tell this from a launch record, so it errs toward not launching a second copy.
test('a note opening like a launch record holds relaunch and says how to end it', async () => {
	const fixture = fixtureFor();
	fixture.note('Manually launched session hit OOM, investigating.');
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).not.toHaveBeenCalled();
	expect(fixture.issues()).toContainEqual(
		expect.objectContaining({ reason: expect.stringContaining('"stopped: <resume brief>"') })
	);
});

test('a run resumed recently on another computer still counts as running', async () => {
	const fixture = fixtureFor();
	fixture.database
		.prepare(
			`INSERT INTO remote_runs (node, id, item_id, tmux, cli, rung, model, effort, state, queued_at, started_at, resumed_at, attempt)
			VALUES ('dcnuc3', 1, ?, 'auto-abc123-r1', 'claude', 'sonnet', 'claude-sonnet-5-6', 'medium', 'running', ?, ?, ?, 1)`
		)
		.run(itemId, start - 6000 * minute, start - 6000 * minute, start);
	expect((await startByHand(fixture)).notes_log).toEqual([]);
});
