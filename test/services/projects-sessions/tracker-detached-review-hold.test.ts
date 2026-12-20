import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import {
	detachedCheckAlertKind,
	getDetachedCheck
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDetachedChecks';
import type { DetachedCheckInspection } from '../../../src/services/projects-sessions/tracker-supervisor-service/detachedCheck.types';
import { inspectSharedQueue } from '../../../src/services/projects-sessions/tracker-supervisor-service/detachedCheckPort';
import { sweepDetachedChecks } from '../../../src/services/projects-sessions/tracker-supervisor-service/detachedCheckRecheck';
import {
	detachedWorld,
	HEAD,
	HEAD2,
	hour,
	portReturning
} from '../../support/trackerDetachedCheckFixture';

const request = '63136beb-2df1-41c9-9285-28918ea7f511';
const id = 'fq4vknf8vv';
/** The exact block fq4vkn run 696 left on dcnuc3. */
const block = `Waiting on shared check ${request} and 2dc1pv review of https://github.com/dafuga/harness/pull/2481 stacked on #2480`;
const approval = `Review approved: PR #2481 at ${HEAD} by 2dc1pv`;

/** Block and end the run the way the NUC replicated them to the hub. */
async function blockedOnNuc(reason = block) {
	const w = detachedWorld();
	w.seed(id);
	await w.act(id, 'start');
	await w.act(id, 'block', { reason });
	const clocks = w.store.database.prepare('SELECT clocks FROM items WHERE id = ?').get(id) as {
		clocks: string;
	};
	const patched = JSON.parse(clocks.clocks) as Record<string, string>;
	patched.blocked_reason = patched.blocked_reason.replace(/^(\d+-\d+)-.+$/, '$1-dcnuc3');
	w.store.database
		.prepare('UPDATE items SET clocks = ? WHERE id = ?')
		.run(JSON.stringify(patched), id);
	w.stall(id, reason, '696');
	const note = (text: string) => w.store.appendLocal({ itemId: id, fields: { 'note+': text } });
	const result = (status: string, commit = HEAD) =>
		note(
			`Shared check ${status} on dcnuc3 for ${commit} (request ${request}). Mode focused. Elapsed 5 ms.`
		);
	const github: { current: DetachedCheckInspection['github'] } = {
		current: { state: 'passed', head: HEAD }
	};
	const port = portReturning(async (record) => ({
		shared: inspectSharedQueue(w.store.node, record),
		github: github.current
	}));
	const sweep = async () => (await sweepDetachedChecks(w.store, port, { now: w.now }))[0];
	const alerts = () => w.alertsFor(id, detachedCheckAlertKind);
	return { w, note, result, github, sweep, alerts };
}

test('the fq4vkn block and run exit keep every prerequisite and open no retro', async () => {
	const { w, sweep, alerts } = await blockedOnNuc();
	expect(await sweep()).toMatchObject({ action: 'waiting' });
	expect(getDetachedCheck(w.store.database, id)).toMatchObject({
		request_id: request,
		queue_host: 'dcnuc3',
		repo: 'dafuga/harness',
		pr: 2481,
		head: HEAD,
		reviewer: '2dc1pv',
		recheck_at: w.now() + 2 * hour,
		state: 'waiting'
	});
	expect(await w.childrenOf(id)).toEqual([]);
	expect(alerts()).toEqual([]);
	expect(w.alertsFor(id, 'session-stall')).toEqual([]);
});

test('a passed check keeps the item blocked until the review, then notifies and launches once', async () => {
	const { w, note, result, sweep, alerts } = await blockedOnNuc();
	await sweep();
	result('passed');
	expect(await sweep()).toMatchObject({ action: 'review' });
	await sweep();
	const blocked = await w.get(id);
	expect(blocked).toMatchObject({ status: 'blocked', blocked_reason: block });
	expect(blocked.auto).toBeFalsy();
	expect(
		blocked.notes_log.filter(({ text }: { text: string }) => text.includes('wakeup held'))
	).toHaveLength(1);
	// Neither another reviewer, another head, nor a plain remark is this review.
	note(`Review approved: PR #2481 at ${HEAD} by jssyw8`);
	note(`Review approved: PR #2481 at ${HEAD2} by 2dc1pv`);
	note('2dc1pv says the review looks good, go ahead and merge');
	expect(await sweep()).toMatchObject({ action: 'review' });
	expect(alerts()).toEqual([]);
	note(approval);
	expect(await sweep()).toMatchObject({ action: 'ready' });
	expect(await sweep()).toBeUndefined();
	const resumed = await w.get(id);
	expect(resumed).toMatchObject({ status: 'in_progress' });
	expect(resumed.notes_log.at(-1).text).toContain('grants no merge permission');
	expect(alerts()).toHaveLength(1);
	expect(alerts()[0].reason).toContain('2dc1pv review');
});

test('an early approval is withdrawn by a later request for changes', async () => {
	const { w, note, result, sweep } = await blockedOnNuc();
	note(approval);
	expect(await sweep()).toMatchObject({ action: 'waiting' });
	w.advance(1000);
	note(`Review changes requested: PR #2481 at ${HEAD} by 2dc1pv`);
	result('passed');
	const held = await sweep();
	expect(held).toMatchObject({ action: 'review' });
	expect(held.reason).toContain('requested changes');
	expect(await w.get(id)).toMatchObject({ status: 'blocked' });
});

test('once verified, operator holds and live runs notify once and never relaunch', async () => {
	const { w, note, result, sweep, alerts } = await blockedOnNuc();
	w.store.appendLocal({ itemId: id, fields: { schedule_never: 1 } });
	result('passed');
	note(approval);
	expect(await sweep()).toMatchObject({ action: 'held' });
	await sweep();
	expect(alerts()).toHaveLength(1);
	expect(alerts()[0].reason).toContain('Item stays blocked: operator hold');
	const [{ id: alertId }] = alerts();
	w.store.database
		.prepare(
			`INSERT INTO runs(id, item_id, rung, cli, model, state, queued_at, started_at, auto_token)
			VALUES (697, ?, 'ember', 'muse', 'muse-ember-1.1', 'running', ?, ?, 'live-token')`
		)
		.run(id, w.now(), w.now());
	w.store.appendLocal({ itemId: id, fields: { schedule_never: 0 } });
	expect((await sweep()).reason).toContain('live run #697');
	expect(await w.get(id)).toMatchObject({ status: 'blocked' });
	w.store.database.prepare("UPDATE runs SET state = 'finished' WHERE id = 697").run();
	expect(await sweep()).toMatchObject({ action: 'ready' });
	expect(alerts().map((alert) => alert.id)).toEqual([alertId]);
});

test.each(['before the check ends', 'while only the review is pending'])(
	'a wait that goes stale %s alerts its owner once',
	async (when) => {
		const { w, result, github, sweep, alerts } = await blockedOnNuc();
		await sweep();
		if (when.startsWith('while')) result('passed');
		await sweep();
		w.advance(2 * hour);
		expect(await sweep()).toMatchObject({ action: 'stale' });
		const [{ id: alertId, reason }] = alerts();
		expect(reason).toContain('2dc1pv review');
		github.current = { state: 'passed', head: HEAD, run: 'https://github.com/run/2' };
		w.advance(hour);
		await sweep();
		expect(alerts().map((alert) => alert.id)).toEqual([alertId]);
		expect(await w.childrenOf(id)).toEqual([]);
		expect(await w.get(id)).toMatchObject({ status: 'blocked' });
	}
);

test('a failed request, a different tested head or an unreadable PR never relaunches', async () => {
	const failed = await blockedOnNuc();
	failed.note(approval);
	failed.result('failed');
	expect(await failed.sweep()).toMatchObject({ action: 'failed' });
	await failed.sweep();
	failed.w.stall(id, block, '698');
	expect(failed.alerts()).toHaveLength(1);
	expect(await failed.w.childrenOf(id)).toEqual([]);

	const moved = await blockedOnNuc();
	moved.note(approval);
	await moved.sweep();
	moved.result('passed', HEAD2);
	expect(await moved.sweep()).toMatchObject({ action: 'superseded' });
	expect(moved.alerts()).toHaveLength(1);

	const unreadable = await blockedOnNuc();
	unreadable.github.current = undefined;
	unreadable.result('passed');
	unreadable.note(approval);
	expect(await unreadable.sweep()).toMatchObject({ action: 'waiting' });
	for (const { w } of [failed, moved, unreadable])
		expect(await w.get(id)).toMatchObject({ status: 'blocked' });
});

test('a review added to a recorded wait is kept, and rewording cannot drop it', async () => {
	const { w, result, sweep } = await blockedOnNuc(
		`Waiting on shared check ${request} for PR #2481`
	);
	await sweep();
	expect(getDetachedCheck(w.store.database, id)?.reviewer).toBeNull();
	for (const reason of [
		`Waiting on shared check ${request} and owner review of PR #2481`,
		`Waiting on shared check ${request} for PR #2481`
	]) {
		await w.act(id, 'block', { reason });
		await sweep();
		expect(getDetachedCheck(w.store.database, id)).toMatchObject({
			reviewer: 'Chief of Staff',
			head: HEAD
		});
	}
	result('passed');
	expect(await sweep()).toMatchObject({ action: 'review' });
});

test('a table written before reviews existed gains the reviewer column', () => {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	database.exec(
		'CREATE TABLE tracker_detached_checks (item_id TEXT PRIMARY KEY, request_id TEXT NOT NULL)'
	);
	database.exec("INSERT INTO tracker_detached_checks VALUES ('old00001', 'kept')");
	expect(getDetachedCheck(database, 'old00001')).toMatchObject({
		request_id: 'kept',
		reviewer: null
	});
});
