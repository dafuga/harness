import { test } from 'vitest';
import { world, productionReason } from '../../support/trackerDependencyStallFixture';
import { expect } from '../../verificationExpect';
import {
	dependencyWaitAlertKind,
	sweepDependencyWaits
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { releaseTrackerDependencies } from '../../../src/services/projects-sessions/tracker-supervisor-service/releaseTrackerDependencies';

const UP = 'upstrm01';
const DOWN = 'downstrm9';

test('an explicit dependency block on a missing upstream alerts its owner once and creates no retro', async () => {
	const w = world();
	w.seed(DOWN, 'Daniel');
	const reason = 'waiting on missing9x';
	await w.act(DOWN, 'block', { reason });
	// The run-exit report is the twin of the block transition: same cause, new identity.
	w.stall(DOWN, 'blocked', reason, '9101');
	expect(await w.childrenOf(DOWN)).toEqual([]);
	expect(w.alertsFor(DOWN, 'session-stall')).toEqual([]);
	const alerts = w.alertsFor(DOWN, dependencyWaitAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('missing9x');
	expect(alerts[0].reason).toContain('Daniel');
});

test('a structured dependency block on a missing upstream routes to its blocked owner once', async () => {
	const w = world();
	w.seed(DOWN);
	await w.act(DOWN, 'block', {
		reason: 'waiting on missing9x',
		on: 'missing9x',
		owner: 'Chief of Staff'
	});
	w.stall(DOWN, 'blocked', 'waiting on missing9x', '9102');
	w.tick(10 * 60_000);
	w.stall(DOWN, 'blocked', 'waiting on missing9x', '9103');
	expect(await w.childrenOf(DOWN)).toEqual([]);
	const alerts = w.alertsFor(DOWN, dependencyWaitAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('Chief of Staff');
});

test('a run-exit report processed after the dependency released creates no retro', async () => {
	const w = world();
	w.seed(UP);
	w.seed(DOWN);
	await w.act(DOWN, 'block', { reason: `waiting on ${UP}` });
	await w.act(UP, 'done', { note: 'promotion verified' });
	releaseTrackerDependencies(w.store);
	expect(await w.get(DOWN)).toMatchObject({ status: 'in_progress' });
	w.stall(DOWN, 'blocked', `waiting on ${UP}`, '9104');
	expect(await w.childrenOf(DOWN)).toEqual([]);
	expect(w.alertsFor(DOWN, 'session-stall')).toEqual([]);
});

test('an unexplained blocked run still creates a retro', async () => {
	const w = world();
	w.seed(DOWN);
	await w.act(DOWN, 'block', { reason: 'The deployed gate failed twice.' });
	expect(await w.childrenOf(DOWN)).toMatchObject([{ title: expect.stringContaining('Retro:') }]);
});

test('a structured release wait stays quiet before recheck and routes to its owner instead of a retro when missed', async () => {
	const w = world();
	w.seed(DOWN);
	const reason = 'waiting on PR #3265 merge and primary Mac install';
	const recheck = new Date(Date.UTC(2026, 11, 20, 5, 0, 0)).toISOString();
	await w.act(DOWN, 'block', { reason, owner: 'Chief of Staff', recheck });
	w.stall(DOWN, 'blocked', reason, '9201');
	expect(await w.childrenOf(DOWN)).toEqual([]);
	expect(w.alertsFor(DOWN, dependencyWaitAlertKind)).toEqual([]);
	// Once the recheck passes, both sweep and a late stall report route to the named owner with no retro.
	w.tick(65 * 60_000);
	sweepDependencyWaits(w.store, Date.UTC(2026, 11, 20, 5, 5, 0));
	w.stall(DOWN, 'blocked', reason, '9202');
	expect(await w.childrenOf(DOWN)).toEqual([]);
	expect(w.alertsFor(DOWN, 'session-stall')).toEqual([]);
	const alerts = w.alertsFor(DOWN, dependencyWaitAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('PR #3265');
	expect(alerts[0].reason).toContain('Chief of Staff');
	expect(alerts[0].reason).toContain(recheck);
});

test('blocking on an ignored upstream item alerts the owner immediately instead of staying pending', async () => {
	const w = world();
	w.seed('tzd4cw00');
	w.store.appendLocal({ itemId: 'tzd4cw00', fields: { status: 'ignored' } });
	w.seed(DOWN);
	const recheck = new Date(Date.UTC(2026, 11, 20, 6, 0, 0)).toISOString();
	await w.act(DOWN, 'block', {
		reason: 'waiting on tzd4cw00',
		on: 'tzd4cw00',
		owner: 'Chief of Staff',
		recheck
	});
	expect(await w.childrenOf(DOWN)).toEqual([]);
	const alerts = w.alertsFor(DOWN, dependencyWaitAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('tzd4cw');
	expect(alerts[0].reason).toContain('Chief of Staff');
});

const sha = 'a'.repeat(40);
const production = {
	reason: `production #3265 ${sha} | Platforms | 2026-12-20T06:00:00Z | deploy access denied on MacBookPro.home`,
	owner: 'Reviewer',
	recheck: '2026-12-20T05:00:00.000Z'
};

test('refused deploy access needs named, timed checkpoints and escalates one missed review', async () => {
	const w = world();
	w.seed(DOWN);
	for (const reason of [
		'deploy access denied',
		'waiting on production rollout and review',
		production.reason.replace(sha, 'abcdef')
	])
		await w.act(DOWN, 'block', { reason }, 'Worker', 400);
	await w.act(DOWN, 'block', { ...production, owner: '' }, 'Worker', 400);
	await w.act(DOWN, 'block', { ...production, recheck: '2026-12-20T07:00:00Z' }, 'Worker', 400);
	await w.act(DOWN, 'block', production);
	await w.act(DOWN, 'note', { text: 'production approve ' + sha }, 'Reviewer', 409);
	await w.act(DOWN, 'note', { text: 'production ack-review ' + sha }, 'Worker', 403);
	await w.act(DOWN, 'unblock', {}, 'Worker', 409);
	expect(await w.childrenOf(DOWN)).toEqual([]);
	expect(w.alertsFor(DOWN, dependencyWaitAlertKind)).toEqual([]);
	w.tick(61 * 60_000);
	sweepDependencyWaits(w.store);
	w.stall(DOWN, 'blocked', production.reason, '5303');
	await w.act(DOWN, 'note', { text: 'production ack-review ' + sha }, 'Reviewer');
	sweepDependencyWaits(w.store);
	const alerts = w.alertsFor(DOWN, dependencyWaitAlertKind);
	expect(alerts).toHaveLength(1);
	for (const part of [
		'Chief of Staff',
		'Reviewer',
		sha,
		'MacBookPro.home',
		production.recheck,
		'ack-review'
	])
		expect(alerts[0].reason).toContain(part);
	expect(
		(await w.get(DOWN)).notes_log.filter(({ text }: { text: string }) =>
			text.startsWith('watchdog dependency-wait')
		)
	).toHaveLength(1);
});

test('only reviewed and installed production heads resume once after operator and run holds clear', async () => {
	const w = world();
	w.seed(DOWN);
	const note = (step: string, by: string, status = 200, head = sha) =>
		w.act(DOWN, 'note', { text: 'production ' + step + ' ' + head }, by, status);
	await w.act(DOWN, 'block', production);
	await note('ack-review', 'Reviewer');
	await note('approve', 'Reviewer', 409, 'b'.repeat(40));
	await note('installed', 'Platforms', 409);
	await note('approve', 'Reviewer');
	expect(await w.get(DOWN)).toMatchObject({ status: 'blocked', blocked_owner: 'Platforms' });
	await note('installed', 'Platforms', 409);
	w.tick(121 * 60_000);
	sweepDependencyWaits(w.store);
	expect(w.alertsFor(DOWN, dependencyWaitAlertKind)[0].reason).toContain('ack-rollout');
	await note('ack-rollout', 'Platforms');
	w.store.appendLocal({ itemId: DOWN, fields: { schedule_off: 1 } });
	await note('installed', 'Platforms');
	sweepDependencyWaits(w.store);
	expect(await w.get(DOWN)).toMatchObject({ status: 'blocked' });
	w.store.appendLocal({ itemId: DOWN, fields: { schedule_off: 0 } });
	w.store.database
		.exec(`INSERT INTO runs (id,item_id,auto_token,rung,cli,model,state,queued_at,started_at)
		VALUES (5303,'${DOWN}','token','ember','muse','muse-ember-1.1','running',1,1)`);
	sweepDependencyWaits(w.store);
	expect(await w.get(DOWN)).toMatchObject({ status: 'blocked' });
	w.store.database.exec(
		"UPDATE runs SET state='finished', outcome='blocked', ended_at=2 WHERE id=5303"
	);
	sweepDependencyWaits(w.store);
	const resumed = await w.get(DOWN);
	expect(resumed).toMatchObject({
		status: 'in_progress',
		blocked_reason: null,
		auto: expect.any(String)
	});
	sweepDependencyWaits(w.store);
	expect((await w.get(DOWN)).auto).toBe(resumed.auto);
});

test('a replacement PR head discards the previous approval and rollout acknowledgement', async () => {
	const w = world();
	w.seed(DOWN);
	await w.act(DOWN, 'block', production);
	expect((await w.get(DOWN)).blocked_reason).toBe(productionReason);
	await w.act(DOWN, 'note', { text: 'production ack-review ' + sha }, 'Reviewer');
	await w.act(DOWN, 'note', { text: 'production approve ' + sha }, 'Reviewer');
	await w.act(DOWN, 'note', { text: 'production ack-rollout ' + sha }, 'Platforms');
	const head = 'b'.repeat(40);
	await w.act(DOWN, 'block', { ...production, reason: production.reason.replace(sha, head) });
	for (const revision of [sha, head])
		await w.act(DOWN, 'note', { text: 'production installed ' + revision }, 'Platforms', 409);
	sweepDependencyWaits(w.store);
	expect(await w.get(DOWN)).toMatchObject({ status: 'blocked', blocked_owner: 'Reviewer' });
});
