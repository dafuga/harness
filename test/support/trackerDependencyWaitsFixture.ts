import { expect } from 'vitest';
import type { TrackerNativeRuntimeService } from '../../src/services/projects-sessions/TrackerNativeRuntimeService';
import type { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import {
	dependencyWaitAlertKind,
	sweepDependencyWaits
} from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import type { TrackerWatchdogAlert } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog.types';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerStallFields } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { verifyTriageDependents } from './trackerTriageDependentsFixture';
import {
	verifyAgedLaunchAlert,
	verifySupersededAndDuplicate
} from './trackerSupersededWaitsFixture';
import { verifyParkedAndGatedWaits } from './trackerParkedWaitsFixture';

const [minute, hour] = [60_000, 3_600_000];
const [U1, U2, D1, D2, D3, D4, D5, DUP] =
	'upstrm01 upstrm02 downstrm1 downstrm2 downstrm3 downstrm4 downstrm5 dupitem01'.split(' ');

interface WaitItem {
	status?: string;
	blocked_on?: string;
	auto?: string | null;
	notes_log: { text: string }[];
	[key: string]: unknown;
}

export interface WaitWorld {
	store: TrackerPersistenceService;
	advance: (elapsed: number) => void;
	now: () => number;
	iso: (at: number) => string;
	act: (id: string, verb: string, body?: object) => Promise<WaitItem>;
	blockOn: (
		id: string,
		ref: string,
		opts?: { reason?: string; recheck?: string; note?: string }
	) => Promise<WaitItem>;
	get: (id: string) => Promise<WaitItem>;
	alertsFor: (id: string, kind: string) => TrackerWatchdogAlert[];
	stall: (id: string, kind: string, reason: string, identity: string) => void;
	childrenOf: (id: string) => Promise<unknown[]>;
}

function waitWorld(
	runtime: TrackerNativeRuntimeService,
	advance: (elapsed: number) => void
): WaitWorld {
	const { store, items } = runtime;
	const act = async (id: string, verb: string, body?: object) => {
		const response = await items.handle(
			new Request(`http://tracker.fixture/items/${id}/${verb}`, {
				method: 'POST',
				headers: { 'x-tracker-as': 'Chief of Staff' },
				body: JSON.stringify(body ?? {})
			})
		);
		expect(response.status, `${verb} ${id}`).toBe(200);
		return response.json();
	};
	const iso = (at: number) => new Date(at).toISOString();
	const get = async (id: string) =>
		(await items.handle(new Request(`http://tracker.fixture/items/${id}`))).json();
	const blockOn: WaitWorld['blockOn'] = async (id, ref, opts = {}) =>
		act(id, 'block', {
			reason: opts.reason ?? `waiting on ${ref}`,
			on: ref,
			owner: 'Daniel',
			recheck: opts.recheck ?? iso(runtime.now() + hour),
			...(opts.note ? { note: opts.note } : {})
		});
	const childrenOf = async (id: string) =>
		(
			await items.handle(new Request(`http://tracker.fixture/items?status=all&parent=${id}`))
		).json();
	return {
		store,
		advance,
		now: () => runtime.now(),
		iso,
		act,
		blockOn,
		get,
		alertsFor: (id, kind) =>
			Object.values(readWatchdogAlerts(store)).filter(
				(alert) => alert.item_id === id && alert.kind === kind
			),
		stall: (id, kind, reason, identity) =>
			store.appendLocal({ itemId: id, fields: trackerStallFields(kind, reason, identity) }),
		childrenOf
	};
}

export async function verifyDependencyWaits(
	runtime: TrackerNativeRuntimeService,
	advance: (elapsed: number) => void
) {
	const world = waitWorld(runtime, advance);
	const base = world.now();
	for (const id of [U1, U2, D1, D2, D3, D4, D5, DUP])
		world.store.appendLocal({
			itemId: id,
			fields: { title: id, kind: 'task', project: 'harness', computer: 'daniel-primary-mbp' }
		});
	seedRun(world.store, {
		id: 101,
		itemId: U1,
		state: 'running',
		queuedAt: base - 2 * minute,
		startedAt: base - minute
	});
	await verifyPlainReblockClears(world, base);
	await verifyActivePairAndMissedEta(world, base);
	await verifyExitedAndFailedWaits(world);
	await verifySupersededAndDuplicate(world);
	await verifyParkedAndGatedWaits(world);
	await verifyTriageDependents(world);
	await verifyAgedLaunchAlert(world);
}

async function verifyPlainReblockClears(world: WaitWorld, base: number) {
	await world.blockOn(D5, U1, { recheck: world.iso(base + hour) });
	expect(await world.get(D5)).toMatchObject({ blocked_on: U1, blocked_owner: 'Daniel' });
	await world.act(D5, 'block', { reason: 'The deployed gate failed twice.' });
	expect((await world.get(D5)).blocked_on).toBeUndefined();
	expect(await world.childrenOf(D5)).toHaveLength(1);
}

async function verifyActivePairAndMissedEta(world: WaitWorld, base: number) {
	const reason1 = `waiting on ${U1} staging promotion`;
	const recheck1 = world.iso(base + hour);
	await world.blockOn(D1, U1, { reason: reason1, recheck: recheck1, note: 'PR #2875 next' });
	expect(await world.get(D1)).toMatchObject({
		status: 'blocked',
		blocked_on: U1,
		blocked_owner: 'Daniel',
		blocked_recheck_at: recheck1
	});
	world.stall(D1, 'blocked', reason1, '4740');
	expect(await world.childrenOf(D1)).toEqual([]);
	expect(world.alertsFor(D1, dependencyWaitAlertKind)).toEqual([]);
	world.advance(hour + minute);
	sweepDependencyWaits(world.store);
	sweepDependencyWaits(world.store);
	world.stall(D1, 'blocked', reason1, '4741');
	expect(await world.childrenOf(D1)).toEqual([]);
	const missed = world.alertsFor(D1, dependencyWaitAlertKind);
	expect(missed).toHaveLength(1);
	expect(missed[0].reason).toContain('missed');
	expect(missed[0].reason).toContain('Daniel');
	expect(missed[0].reason).toContain(recheck1);
}

async function verifyExitedAndFailedWaits(world: WaitWorld) {
	world.store.database
		.prepare(
			`UPDATE runs SET state = 'finished', outcome = 'blocked', ended_at = ?, failure_reason = ? WHERE id = 101`
		)
		.run(world.now(), 'promotion gate still running');
	await world.blockOn(D2, U1, { recheck: world.iso(world.now() + 2 * hour) });
	sweepDependencyWaits(world.store);
	sweepDependencyWaits(world.store);
	const d2Notes = (await world.get(D2)).notes_log.map(({ text }) => text);
	expect(
		d2Notes.filter((text) => text.includes('run #101') && text.includes('exited blocked'))
	).toHaveLength(1);
	expect(world.alertsFor(D2, dependencyWaitAlertKind)).toHaveLength(1);
	expect(world.alertsFor(D2, dependencyWaitAlertKind)[0].reason).toContain('stale');
	seedRun(world.store, {
		node: 'harbor-mbp-2',
		id: 202,
		itemId: U2,
		state: 'finished',
		outcome: 'failed',
		failureReason: 'staging promotion failed',
		queuedAt: world.now() - 2 * minute,
		startedAt: world.now() - minute,
		endedAt: world.now()
	});
	await world.blockOn(D3, U2);
	sweepDependencyWaits(world.store);
	sweepDependencyWaits(world.store);
	expect(await world.childrenOf(D3)).toEqual([]);
	const failed = world.alertsFor(D3, dependencyWaitAlertKind);
	expect(failed).toHaveLength(1);
	expect(failed[0].reason).toContain('failed');
	expect(failed[0].reason).toContain('harbor-mbp-2');
}

interface SeedRun {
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

function seedRun(store: TrackerPersistenceService, run: SeedRun) {
	const tail = [
		run.state,
		run.outcome ?? null,
		run.failureReason ?? null,
		run.queuedAt,
		run.startedAt,
		run.endedAt ?? null
	];
	const tailValues = `'seed-token', 'ember', 'muse', 'muse-ember-1.1', ?, ?, ?, ?, ?, ?`;
	if (run.node) {
		store.database
			.prepare(
				`INSERT INTO remote_runs (node, id, item_id, auto_token, rung, cli, model, state, outcome, failure_reason, queued_at, started_at, ended_at) VALUES (?, ?, ?, ${tailValues})`
			)
			.run(run.node, run.id, run.itemId, ...tail);
		return;
	}
	store.database
		.prepare(
			`INSERT INTO runs (id, item_id, auto_token, rung, cli, model, state, outcome, failure_reason, queued_at, started_at, ended_at) VALUES (?, ?, ${tailValues})`
		)
		.run(run.id, run.itemId, ...tail);
}
