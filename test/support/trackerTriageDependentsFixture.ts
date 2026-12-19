import { expect } from 'vitest';
import {
	dependencyWaitAlertKind,
	sweepDependencyWaits
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { releaseTrackerDependencies } from '../../src/services/projects-sessions/tracker-supervisor-service/releaseTrackerDependencies';
import type { WaitWorld } from './trackerDependencyWaitsFixture';

const day = 24 * 60 * 60_000;
// Modeled on bbwxfs (parked dependent), qs1qgx (ignored upstream, no date) and
// 9z0dtp (ignored upstream parked until a date). Short ids are what prose reasons name.
const QS = 'qs1qgxrtjx';
const NZ = '9z0dtppezb';
const BB = 'bbwxfszrds';
const ACTIVE_STRUCT = 'actstr0001';
const ACTIVE_LEGACY = 'actleg0001';
const CHAIN_MID = 'middep0001';
const BB_REASON =
	'parked: depends on qs1qgx and 9z0dtp, both set aside in the 15 Dec triage; ' +
	'not on PRIORITIES.md. Revisit with the harness-tester (yrbfwx) Mac VM work.';

/**
 * Triage parks/ignores upstreams; dependents reviewed in the same sweep pass:
 * - intentionally prose-parked dependent: no generic stall retro, no alert, no launch
 * - active structured and legacy multi-item dependents: exactly one owner review alert
 *   per distinct input set across repeat sweeps and stall reports, still blocked
 * - holds and auto-launch tokens preserved; ignored upstreams never release dependents
 */
export async function verifyTriageDependents(world: WaitWorld) {
	const until = world.iso(world.now() + 30 * day);
	await seedTriageItems(world, until);
	const autos = await verifyParkedDependentStaysQuiet(world);
	await verifyActiveDependentsSurfaceOnce(world, until, autos);
	await verifyChangedUpstreamResurfacesOnce(world, autos);
}

async function seedTriageItems(world: WaitWorld, until: string) {
	for (const [id, fields] of [
		[QS, { title: 'Container browser viewer: add nav controls' }],
		[NZ, { title: 'Container browser: private takeover for card entry' }],
		[BB, { title: 'Harness container browser: full non-headless Chrome', auto: null }],
		[ACTIVE_STRUCT, { title: 'Structured dependent', auto: 'tok-struct-1' }],
		[ACTIVE_LEGACY, { title: 'Legacy multi dependent', owner: 'Chief of Staff' }],
		[CHAIN_MID, { title: 'Mid-chain dependent' }]
	] as const)
		world.store.appendLocal({
			itemId: id,
			fields: { kind: 'task', project: 'harness', computer: 'daniel-primary-mbp', ...fields }
		});
	// Triage pass parks both upstreams first, one undated, one dated, as on 15 Dec.
	// Parking before blocking dependents keeps their block-time stall reports inside the
	// dependency review path; the sweeps below then prove repeat-pass idempotence.
	await seedExitedUpstreamRun(world);
	await world.act(QS, 'ignore', {
		reason: 'Triage 15 Dec: stale/obsolete',
		by: 'Chief of Staff'
	});
	await world.act(NZ, 'ignore', {
		reason: 'Triage 15 Dec: parked (not on PRIORITIES.md)',
		by: 'Chief of Staff',
		until
	});
	await world.act(BB, 'block', { reason: BB_REASON });
	await world.blockOn(ACTIVE_STRUCT, QS, {
		reason: 'waiting on qs1qgx viewer approval',
		recheck: world.iso(world.now() + 2 * 60 * 60_000)
	});
	await world.act(ACTIVE_LEGACY, 'block', {
		reason:
			'Waiting on qs1qgx for reachable paired viewing and on 9z0dtp for the executor takeover before acceptance.'
	});
	await world.blockOn(CHAIN_MID, NZ, { reason: 'waiting on 9z0dtp takeover' });
}

async function seedExitedUpstreamRun(world: WaitWorld) {
	// qs1qgx's last run exited blocked on 9z0dtp; the exit is persisted on dependents once.
	world.store.database
		.prepare(
			`INSERT INTO runs (id, item_id, auto_token, rung, cli, model, state, outcome, failure_reason, queued_at, started_at, ended_at)
			VALUES (9101, ?, 'seed-token', 'ember', 'muse', 'muse-ember-1.1', 'finished', 'blocked', 'Waiting on 9z0dtp for the executor', ?, ?, ?)`
		)
		.run(QS, world.now() - 2 * 60_000, world.now() - 60_000, world.now());
}

async function verifyParkedDependentStaysQuiet(world: WaitWorld) {
	const autos = {
		[ACTIVE_STRUCT]: (await world.get(ACTIVE_STRUCT)).auto,
		[ACTIVE_LEGACY]: (await world.get(ACTIVE_LEGACY)).auto
	};
	const bb = await world.get(BB);
	expect(bb).toMatchObject({ status: 'blocked' });
	expect(bb.blocked_on).toBeUndefined();
	world.stall(BB, 'blocked', BB_REASON, 'e9z001');
	sweepDependencyWaits(world.store);
	sweepDependencyWaits(world.store);
	world.stall(BB, 'blocked', BB_REASON, 'e9z002');
	expect(await world.childrenOf(BB)).toEqual([]);
	expect(world.alertsFor(BB, dependencyWaitAlertKind)).toEqual([]);
	expect(await world.get(BB)).toMatchObject({ status: 'blocked', auto: null });
	return autos;
}

async function verifyActiveDependentsSurfaceOnce(
	world: WaitWorld,
	until: string,
	autos: Record<string, unknown>
) {
	for (let sweep = 0; sweep < 3; sweep++) sweepDependencyWaits(world.store);
	world.stall(ACTIVE_STRUCT, 'blocked', 'waiting on qs1qgx viewer approval', 'e9z003');
	world.stall(ACTIVE_LEGACY, 'failed', 'run ended failed', 'e9z004');
	sweepDependencyWaits(world.store);

	const structured = world.alertsFor(ACTIVE_STRUCT, dependencyWaitAlertKind);
	expect(structured).toHaveLength(1);
	expect(structured[0].reason).toContain('paused');
	expect(structured[0].reason).toContain('qs1qgx');
	expect(structured[0].reason).toContain('Daniel');
	expect(structured[0].reason).toContain('explicit disposition');
	expect(structured[0].reason).toContain('dated or');
	expect(await world.childrenOf(ACTIVE_STRUCT)).toEqual([]);

	const legacy = world.alertsFor(ACTIVE_LEGACY, dependencyWaitAlertKind);
	expect(legacy).toHaveLength(1);
	expect(legacy[0].reason).toContain('qs1qgx');
	expect(legacy[0].reason).toContain('9z0dtp');
	expect(legacy[0].reason).toContain(until);
	expect(await world.childrenOf(ACTIVE_LEGACY)).toEqual([]);

	const chained = world.alertsFor(CHAIN_MID, dependencyWaitAlertKind);
	expect(chained).toHaveLength(1);
	expect(chained[0].reason).toContain('9z0dtp');
	expect(chained[0].reason).toContain(until);

	// Run exit persisted on the structured dependent exactly once across sweeps.
	const structNotes = (await world.get(ACTIVE_STRUCT)).notes_log.map(({ text }) => text);
	expect(
		structNotes.filter((text) => text.includes('run #9101') && text.includes('exited blocked'))
	).toHaveLength(1);

	// No accidental launch: ignored upstreams never release, autos and blocks preserved.
	releaseTrackerDependencies(world.store);
	for (const id of [BB, ACTIVE_STRUCT, ACTIVE_LEGACY, CHAIN_MID])
		expect(await world.get(id)).toMatchObject({ status: 'blocked' });
	expect((await world.get(ACTIVE_STRUCT)).auto).toBe(autos[ACTIVE_STRUCT]);
	expect((await world.get(ACTIVE_LEGACY)).auto).toBe(autos[ACTIVE_LEGACY]);
	expect((await world.get(BB)).blocked_on).toBeUndefined();
}

async function verifyChangedUpstreamResurfacesOnce(
	world: WaitWorld,
	autos: Record<string, unknown>
) {
	// Unignoring the primary upstream changes the input set: one fresh stale alert replaces
	// the parked one under the same key; repeat sweeps still do not duplicate or retro.
	await world.act(QS, 'unignore', {});
	sweepDependencyWaits(world.store);
	sweepDependencyWaits(world.store);
	const structured = world.alertsFor(ACTIVE_STRUCT, dependencyWaitAlertKind);
	expect(structured).toHaveLength(1);
	expect(structured[0].reason).toContain('stale');
	expect(await world.childrenOf(ACTIVE_STRUCT)).toEqual([]);
	expect((await world.get(ACTIVE_STRUCT)).auto).toBe(autos[ACTIVE_STRUCT]);
	releaseTrackerDependencies(world.store);
	expect(await world.get(ACTIVE_STRUCT)).toMatchObject({ status: 'blocked' });
}
