import { expect } from 'vitest';
import {
	dependencyWaitAlertKind,
	sweepDependencyWaits
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { releaseTrackerDependencies } from '../../src/services/projects-sessions/tracker-supervisor-service/releaseTrackerDependencies';
import type { WaitWorld } from './trackerDependencyWaitsFixture';
import type { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';

const OLD = 'oldup001';
const CUR = 'currheld1';
const WAIT = 'parkwait1';
const MISS = 'missup001';
const MWAIT = 'misswait1';
const GATE = 'gateup001';
const PARKW = 'parkwait2';
const FLAGW = 'flagwait1';
const COMP = 'campwait1';
const minute = 60_000;
const hour = 60 * minute;

interface ParkedCtx {
	recheck: string;
	evidence: string;
}

/**
 * Regression for the rqa8vc repark: a monitored wait on the old upstream goes stale, Chief of
 * Staff reparks onto a held upstream whose latest run was cancelled-before-startup using free
 * text (`parked behind <id>: <evidence>`, no structured flags), and the checkpoint alert must
 * name the current owner and upstream, expose the cancelled run and the explicit hold, and hand
 * off only when the current upstream completes — with rollout/parked holds still respected.
 */
export async function verifyParkedRepark(world: WaitWorld) {
	const ctx = await seedParkedRepark(world);
	await verifyParkedCheckpoint(world, ctx);
	await verifyParkedHandoff(world, ctx);
}

function seedParkedItems(world: WaitWorld) {
	for (const id of [OLD, CUR, WAIT, MISS, MWAIT, GATE, PARKW, FLAGW, COMP])
		world.store.appendLocal({
			itemId: id,
			fields: { title: id, kind: 'task', project: 'harness', computer: 'daniel-primary-mbp' }
		});
	world.store.appendLocal({
		itemId: CUR,
		fields: { schedule_off: 1, schedule_hold_reason: 'Update paused by operator' }
	});
}

async function seedParkedRepark(world: WaitWorld): Promise<ParkedCtx> {
	seedParkedItems(world);
	seedRun(world.store, {
		id: 301,
		itemId: OLD,
		state: 'finished',
		outcome: 'blocked',
		failureReason: 'old promotion gate still running',
		queuedAt: world.now() - 2 * minute,
		startedAt: world.now() - minute,
		endedAt: world.now()
	});
	const recheck = world.iso(world.now() + hour);
	await world.blockOn(WAIT, OLD, { recheck });
	sweepDependencyWaits(world.store);
	sweepDependencyWaits(world.store);
	const stale = world.alertsFor(WAIT, dependencyWaitAlertKind);
	expect(stale).toHaveLength(1);
	expect(stale[0].reason).toContain(OLD.slice(0, 6));
	expect(stale[0].reason).toContain('stale');
	// Repark onto the held, cancelled upstream with free text only.
	seedRun(world.store, {
		id: 302,
		itemId: CUR,
		state: 'finished',
		outcome: 'abandoned',
		failureReason: 'launch cancelled before startup',
		queuedAt: world.now() - 2 * minute,
		startedAt: world.now() - minute,
		endedAt: world.now()
	});
	const evidence = 'verify approved rollout, one receipt and matching Mac file readback';
	const reparked = await world.act(WAIT, 'block', {
		reason: `parked behind ${CUR}: ${evidence}`
	});
	expect(reparked.dependency_warning).toBeUndefined();
	expect(await world.get(WAIT)).toMatchObject({
		status: 'blocked',
		blocked_on: CUR,
		blocked_owner: 'Daniel',
		blocked_recheck_at: recheck,
		blocked_reason: `parked behind ${CUR}: ${evidence}`
	});
	// The superseded upstream completing must not release or wake the waiter.
	await world.act(OLD, 'done', { note: 'old promotion verified elsewhere' });
	releaseTrackerDependencies(world.store);
	expect(await world.get(WAIT)).toMatchObject({ status: 'blocked', blocked_on: CUR });
	expect(world.alertsFor(WAIT, 'blocker-done')).toEqual([]);
	return { recheck, evidence };
}

async function verifyParkedCheckpoint(world: WaitWorld, ctx: ParkedCtx) {
	const { recheck } = ctx;
	// Compound parked prose with an extra prerequisite warns and derives nothing.
	const compound = await world.act(COMP, 'block', {
		reason: `parked behind ${MISS} and rollout approval`
	});
	expect(compound.dependency_warning).toContain(`parked behind ${MISS}`);
	expect((await world.get(COMP)).blocked_on).toBeUndefined();
	// A legacy parked row (no structured fields, as stored before derivation existed).
	await world.act(MWAIT, 'block', { reason: `parked behind ${MISS}: evidence needed` });
	world.store.database
		.prepare(
			'UPDATE items SET blocked_on = NULL, blocked_owner = NULL, blocked_recheck_at = ? WHERE id = ?'
		)
		.run(world.iso(world.now() - minute), MWAIT);
	// Past the preserved checkpoint the alert names the current upstream and owner, exposes
	// the cancelled run and the explicit upstream hold, and replaces no stale alert.
	world.advance(hour + minute);
	sweepDependencyWaits(world.store);
	sweepDependencyWaits(world.store);
	const current = world
		.alertsFor(WAIT, dependencyWaitAlertKind)
		.filter((alert) => alert.reason.includes(CUR.slice(0, 6)));
	expect(current).toHaveLength(1);
	expect(current[0].reason).toContain('missed');
	expect(current[0].reason).toContain('Daniel');
	expect(current[0].reason).toContain('cancelled');
	expect(current[0].reason).toContain('held');
	expect(current[0].reason).toContain(recheck);
	expect(current[0].reason).not.toContain(OLD.slice(0, 6));
	// One active dependency-wait alert per item: the current alert replaces the stale one.
	expect(world.alertsFor(WAIT, dependencyWaitAlertKind)).toHaveLength(1);
	const waitNotes = (await world.get(WAIT)).notes_log.map(({ text }) => text);
	expect(
		waitNotes.filter((text) => text.startsWith(`dependency ${CUR.slice(0, 6)} run #302`))
	).toHaveLength(1);
	const missing = world
		.alertsFor(MWAIT, dependencyWaitAlertKind)
		.filter((alert) => alert.reason.includes(MISS.slice(0, 6)));
	expect(missing).toHaveLength(1);
	expect(missing[0].reason).toContain('missing');
	expect(missing[0].reason).toContain('Chief of Staff');
}

async function verifyParkedHandoff(world: WaitWorld, ctx: ParkedCtx) {
	const { evidence } = ctx;
	// Completion of the current upstream hands off with owner and acceptance evidence, while
	// a parked waiter and a waiter awaiting Daniel's rollout approval stay blocked.
	await world.blockOn(PARKW, GATE);
	world.store.appendLocal({
		itemId: PARKW,
		fields: { parked_until: world.iso(world.now() + hour) }
	});
	await world.blockOn(FLAGW, GATE);
	world.store.appendLocal({
		itemId: FLAGW,
		fields: { needs_daniel: 1, question: 'Approve the rollout?', resolved: 0 }
	});
	await world.act(CUR, 'done', { note: 'rebuild verified' });
	await world.act(GATE, 'done', { note: 'gate verified' });
	releaseTrackerDependencies(world.store);
	const handedOff = await world.get(WAIT);
	expect(handedOff).toMatchObject({ status: 'in_progress' });
	expect(handedOff.blocked_on).toBeUndefined();
	expect(handedOff.notes_log.map(({ text }) => text)).toContain(
		`unblocked: dependency ${CUR} is done (owner: Daniel); acceptance evidence: ${evidence}`
	);
	expect(world.alertsFor(WAIT, 'blocker-done')).toHaveLength(1);
	expect(await world.get(PARKW)).toMatchObject({ status: 'blocked', blocked_on: GATE });
	expect(
		(await world.get(PARKW)).notes_log
			.map(({ text }) => text)
			.filter((text) => text.includes('release held (parked until'))
	).toHaveLength(1);
	expect(await world.get(FLAGW)).toMatchObject({ status: 'blocked', blocked_on: GATE });
	expect(await world.get(MWAIT)).toMatchObject({ status: 'blocked' });
}

export interface SeedRun {
	node?: string;
	id: number;
	itemId: string;
	state: string;
	outcome?: string | null;
	failureReason?: string | null;
	queuedAt: number;
	startedAt: number;
	endedAt?: number | null;
}

export function seedRun(store: TrackerPersistenceService, run: SeedRun) {
	const { node, id, itemId, state, outcome, failureReason, queuedAt, startedAt, endedAt } = run;
	const tail = [
		state,
		outcome ?? null,
		failureReason ?? null,
		queuedAt,
		startedAt,
		endedAt ?? null
	];
	const tailValues = `'seed-token', 'ember', 'muse', 'muse-ember-1.1', ?, ?, ?, ?, ?, ?`;
	if (node) {
		store.database
			.prepare(
				`INSERT INTO remote_runs (node, id, item_id, auto_token, rung, cli, model, state, outcome, failure_reason, queued_at, started_at, ended_at) VALUES (?, ?, ?, ${tailValues})`
			)
			.run(node, id, itemId, ...tail);
		return;
	}
	store.database
		.prepare(
			`INSERT INTO runs (id, item_id, auto_token, rung, cli, model, state, outcome, failure_reason, queued_at, started_at, ended_at) VALUES (?, ?, ${tailValues})`
		)
		.run(id, itemId, ...tail);
}
