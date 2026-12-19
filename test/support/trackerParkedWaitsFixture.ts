import { expect } from 'vitest';
import {
	dependencyWaitAlertKind,
	sweepDependencyWaits
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { releaseTrackerDependencies } from '../../src/services/projects-sessions/tracker-supervisor-service/releaseTrackerDependencies';
import type { WaitWorld } from './trackerDependencyWaitsFixture';

const minute = 60_000;
const hour = 60 * minute;
const SPEECH = '30s224vrcn';
const OLD_UP = 'avh0sp0001';
const REBUILD = '2dc1pvvedh';
const VAULT_KEY = 'yv3x739b4m';
const SIBLING_PARKED = 'rqa8vc5xdq';
const PROSE_ONLY = 'prosewait1';

/**
 * Replay 30s224's avh0sp -> 2dc1pv transition with yv3x73 as a remaining gate:
 * - parking/re-pointing preserves structured owner, recheck, gates and explicit hold
 * - paused/failed replacement or expired recheck surfaces an actionable owner alert
 * - completed rebuild alone does not launch speech while Vault (yv3x73) is blocked
 * - explicit parked holds never auto-release; arbitrary prose never infers dependencies
 */
export async function verifyParkedAndGatedWaits(world: WaitWorld) {
	seedReplayItems(world);
	const recheck = world.iso(world.now() + 2 * hour);
	await verifyParkRepointPreservesWait(world, recheck);
	await verifyPausedFailedAndExpiredAlerts(world, recheck);
	await verifyRebuildDoneRespectsGatesAndPark(world);
	await verifyProseDoesNotInfer(world);
}

function seedReplayItems(world: WaitWorld) {
	const items = [
		{ id: SPEECH, title: 'Cheap speech-to-text', owner: 'Chief of Staff' },
		{ id: OLD_UP, title: 'TaskNextStep landing', owner: 'Chief of Staff' },
		{
			id: REBUILD,
			title: 'Hub rebuild',
			owner: 'Chief of Staff',
			schedule_off: 1,
			schedule_hold_reason: 'Automatic launch paused by operator'
		},
		{
			id: VAULT_KEY,
			title: 'Soniox API key via Vault',
			owner: 'Chief of Staff',
			status: 'blocked',
			blocked_reason: 'waiting on x5wtrt'
		},
		{ id: SIBLING_PARKED, title: 'Feedback delivery bug', owner: 'Chief of Staff' },
		{ id: PROSE_ONLY, title: 'Prose-only parked item', owner: 'Chief of Staff' }
	];
	for (const { id, ...fields } of items) {
		world.store.appendLocal({
			itemId: id,
			fields: { kind: 'task', project: 'harness', computer: 'daniel-primary-mbp', ...fields }
		});
	}
}

async function verifyParkRepointPreservesWait(world: WaitWorld, recheck: string) {
	await world.act(SPEECH, 'block', {
		reason: 'waiting on avh0sp',
		on: 'avh0sp',
		owner: 'Chief of Staff',
		recheck,
		gates: ['yv3x73']
	});
	expect(await world.get(SPEECH)).toMatchObject({
		status: 'blocked',
		blocked_on: 'avh0sp',
		blocked_owner: 'Chief of Staff',
		blocked_recheck_at: recheck,
		blocked_gates: ['yv3x73']
	});
	// Chief of Staff parks and re-points avh0sp -> 2dc1pv without repeating owner, recheck or gates.
	await world.act(SPEECH, 'block', {
		reason: 'parked: waits on Hub rebuild (2dc1pv) instead of avh0sp',
		on: '2dc1pv',
		park: true
	});
	expect(await world.get(SPEECH)).toMatchObject({
		status: 'blocked',
		blocked_on: '2dc1pv',
		blocked_owner: 'Chief of Staff',
		blocked_recheck_at: recheck,
		blocked_gates: ['yv3x73'],
		blocked_parked: true
	});
	// Sibling parked item behind 2dc1pv with no extra gates still keeps its explicit park hold.
	await world.act(SIBLING_PARKED, 'block', {
		reason: 'parked behind 2dc1pv',
		on: '2dc1pv',
		owner: 'Chief of Staff',
		recheck,
		park: true
	});
	expect(await world.get(SIBLING_PARKED)).toMatchObject({
		status: 'blocked',
		blocked_on: '2dc1pv',
		blocked_parked: true
	});
}

async function verifyPausedFailedAndExpiredAlerts(world: WaitWorld, recheck: string) {
	// 1. Replacement 2dc1pv is paused (schedule_off=1, no runs): must alert owner immediately.
	sweepDependencyWaits(world.store);
	const pausedAlerts = world.alertsFor(SPEECH, dependencyWaitAlertKind);
	expect(pausedAlerts).toHaveLength(1);
	expect(pausedAlerts[0].reason).toContain('paused');
	expect(pausedAlerts[0].reason).toContain('2dc1pv');
	expect(pausedAlerts[0].reason).toContain('Chief of Staff');
	// 2. Replacement 2dc1pv unpaused, then run exits abandoned: must surface failed alert.
	world.store.appendLocal({
		itemId: REBUILD,
		fields: { schedule_off: 0, schedule_hold_reason: null }
	});
	world.store.database
		.prepare(
			`INSERT INTO runs (id, item_id, auto_token, rung, cli, model, state, outcome, failure_reason, queued_at, started_at, ended_at)
			VALUES (4786, ?, 'seed-token', 'ember', 'muse', 'muse-ember-1.1', 'finished', 'abandoned', 'launch cancelled before startup', ?, ?, ?)`
		)
		.run(REBUILD, world.now() - 2 * minute, world.now() - minute, world.now());
	sweepDependencyWaits(world.store);
	const failedAlerts = world.alertsFor(SPEECH, dependencyWaitAlertKind);
	expect(failedAlerts).toHaveLength(1);
	expect(failedAlerts[0].reason).toContain('failed');
	expect(failedAlerts[0].reason).toContain('abandoned');
	// 3. Replacement 2dc1pv has a live run, then recheck expires: must surface missed alert.
	world.store.database
		.prepare(
			`INSERT INTO runs (id, item_id, auto_token, rung, cli, model, state, queued_at, started_at)
			VALUES (4787, ?, 'seed-token', 'ember', 'muse', 'muse-ember-1.1', 'running', ?, ?)`
		)
		.run(REBUILD, world.now(), world.now());
	world.advance(2 * hour + minute);
	sweepDependencyWaits(world.store);
	const missedAlerts = world.alertsFor(SPEECH, dependencyWaitAlertKind);
	expect(missedAlerts).toHaveLength(1);
	expect(missedAlerts[0].reason).toContain('missed');
	expect(missedAlerts[0].reason).toContain(recheck);
}

async function verifyRebuildDoneRespectsGatesAndPark(world: WaitWorld) {
	// Superseded avh0sp finishing must not wake or release 30s224.
	await world.act(OLD_UP, 'done', { note: 'superseded item closed' });
	releaseTrackerDependencies(world.store);
	expect(await world.get(SPEECH)).toMatchObject({ status: 'blocked', blocked_on: '2dc1pv' });
	expect(world.alertsFor(SPEECH, 'blocker-done')).toEqual([]);
	// Completing 2dc1pv alone must NOT launch 30s224 while parked and while yv3x73 is blocked,
	// and must NOT auto-release sibling parked item rqa8vc.
	await world.act(REBUILD, 'done', { note: 'Hub rebuild shipped' });
	releaseTrackerDependencies(world.store);
	releaseTrackerDependencies(world.store);
	const speechAfterRebuild = await world.get(SPEECH);
	expect(speechAfterRebuild).toMatchObject({
		status: 'blocked',
		blocked_on: '2dc1pv',
		blocked_gates: ['yv3x73'],
		blocked_parked: true,
		auto: null
	});
	expect(
		speechAfterRebuild.notes_log.filter(
			({ text }) => text.includes('2dc1pv') && text.includes('yv3x73')
		)
	).toHaveLength(1);
	expect(world.alertsFor(SPEECH, 'blocker-done')[0]?.reason).toContain('yv3x73');
	expect(await world.get(SIBLING_PARKED)).toMatchObject({
		status: 'blocked',
		blocked_parked: true,
		auto: null
	});
	// Even after unparking 30s224, completed 2dc1pv alone must still NOT launch while yv3x73 is blocked.
	await world.act(SPEECH, 'block', {
		reason: 'waiting on 2dc1pv and yv3x73',
		on: '2dc1pv',
		park: false
	});
	releaseTrackerDependencies(world.store);
	expect(await world.get(SPEECH)).toMatchObject({
		status: 'blocked',
		blocked_gates: ['yv3x73'],
		auto: null
	});
	// Once yv3x73 is also done, unparked 30s224 releases cleanly while parked sibling stays blocked.
	await world.act(VAULT_KEY, 'done', { note: 'Soniox key provisioned in Vault' });
	releaseTrackerDependencies(world.store);
	const released = await world.get(SPEECH);
	expect(released.status).toBe('in_progress');
	expect(released.blocked_on).toBeUndefined();
	expect(released.blocked_gates).toBeUndefined();
	expect(released.blocked_parked).toBeUndefined();
	expect(await world.get(SIBLING_PARKED)).toMatchObject({
		status: 'blocked',
		blocked_parked: true
	});
}

async function verifyProseDoesNotInfer(world: WaitWorld) {
	await world.act(PROSE_ONLY, 'block', {
		reason: 'parked: waits on the Hub rebuild (2dc1pv) plus Soniox key (yv3x73)'
	});
	const prose = await world.get(PROSE_ONLY);
	expect(prose.status).toBe('blocked');
	expect(prose.blocked_on).toBeUndefined();
	expect(prose.blocked_gates).toBeUndefined();
	expect(prose.blocked_parked).toBeUndefined();
	releaseTrackerDependencies(world.store);
	expect((await world.get(PROSE_ONLY)).status).toBe('blocked');
}
