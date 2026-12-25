import { afterEach, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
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
	fixture.database
		.prepare(
			`INSERT INTO runs (item_id, tmux, cli, rung, model, effort, state, outcome, queued_at, started_at, ended_at, auto_token, attempt)
			VALUES (?, 'auto-abc123-r1', 'claude', 'sonnet', 'claude-sonnet-5-6', 'medium', 'finished', 'failed', ?, ?, ?, 'old', 1)`
		)
		.run(itemId, start + minute, start + minute, start + 10 * minute);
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

test('a heartbeat closes the open unknown-liveness alert', async () => {
	const fixture = fixtureFor();
	fixture.note(started);
	fixture.at(60);
	await fixture.tick();
	expect(alerts(fixture)).toEqual([`${itemId}:manual-liveness-unknown`]);
	fixture.note('session heartbeat: still alive');
	await fixture.tick();
	expect(alerts(fixture)).toEqual([]);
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
	['due', '2027-04-31']
])('the unreadable %s date %s is reported and launches nothing', async (field, value) => {
	const fixture = fixtureFor({ [field]: value });
	fixture.at(60);
	await fixture.tick();
	expect(fixture.launch).not.toHaveBeenCalled();
	expect(fixture.items.getStored(itemId).blocked_reason).toContain(`"${value}" cannot be read`);
});

test('unknown liveness tells Chief of Staff once and launches nothing', async () => {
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
});

test('a recovery notice for started work does not defer its next check to the due date', async () => {
	const due = new Date(start + 6000 * minute).toISOString();
	const fixture = fixtureFor({ due });
	fixture.database
		.prepare(
			`INSERT INTO runs (item_id, tmux, cli, rung, model, effort, state, outcome, queued_at, started_at, ended_at, auto_token, attempt)
			VALUES (?, 'auto-abc123-r1', 'claude', 'sonnet', 'unknown', 'medium', 'finished', 'failed', ?, ?, ?, 'old', 1)`
		)
		.run(itemId, start, start, start + minute);
	fixture.at(60);
	await fixture.tick();
	const stored = fixture.store.getMeta('watchdog_alerts') ?? '';
	expect(stored).toContain('no verified model');
	expect(stored).toContain('Next eligible check: on the next watchdog pass');
});
