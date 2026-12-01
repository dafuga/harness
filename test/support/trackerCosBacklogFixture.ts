import { DatabaseSync } from 'node:sqlite';
import { ensureTrackerRunSchema } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerCosRound } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosRound';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import type { TrackerWatchdogAlert } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog.types';
import type { BacklogWorld } from './trackerCosBacklogFixture.types';
import { minute } from './trackerCosDeliveryFixture';

/** 29 Nov 18:58 UTC, when the first of the recorded messages was raised. */
export const raisedFrom = Date.UTC(2026, 10, 29, 18, 58);
/** 1 Dec 09:50 UTC, when Chief of Staff logged the first of them as a stale replay. */
export const deliveredFrom = Date.UTC(2026, 11, 1, 9, 50);

/**
 * The 13 messages Chief of Staff logged as stale replays on 1 Dec, in the order they arrived.
 * Each is the item, the seconds after `raisedFrom` it was raised, and its length. Item IDs and
 * message text are replaced.
 */
const recordedMessages: [item: number, seconds: number, length: number][] = [
	[0, 17, 306],
	[1, 964, 295],
	[1, 1027, 282],
	[2, 1166, 420],
	[3, 1225, 284],
	[3, 1999, 327],
	[4, 2542, 329],
	[5, 3668, 301],
	[5, 3809, 300],
	[1, 3849, 299],
	[6, 4005, 454],
	[5, 4355, 356],
	[7, 4397, 469]
];

/** Per item: the minute its status last changed, and each run's start and end minute. */
const recordedItems: { blocked: number; runs: [start: number, end: number][] }[] = [
	{ blocked: 2320, runs: [[-10, 7]] },
	{
		blocked: 2315,
		runs: [
			[-9, 57],
			[58, 82]
		]
	},
	{ blocked: 273, runs: [[-10, 273]] },
	{
		blocked: 2345,
		runs: [
			[17, 39],
			[2339, 2345]
		]
	},
	{ blocked: 2292, runs: [] },
	{ blocked: 73, runs: [[57, 73]] },
	{ blocked: 78, runs: [[61, 78]] },
	{ blocked: 90, runs: [[54, 90]] }
];

export async function backlogWorld(prove: (world: BacklogWorld) => Promise<void>) {
	const database = new DatabaseSync(':memory:');
	let clock = raisedFrom - 24 * 60 * minute;
	const store = new TrackerPersistenceService(database, 'fixture-hub', { now: () => clock });
	ensureTrackerRunSchema(database);
	const world: BacklogWorld = {
		store,
		change(id, at, fields) {
			if (at < clock) throw new Error('Fixture changes must be made in time order.');
			clock = at;
			store.appendLocal({ itemId: id, fields });
		},
		run(id, startedAt, endedAt) {
			database
				.prepare(
					`INSERT INTO runs(item_id, rung, cli, model, state, queued_at, started_at, ended_at)
					VALUES (?, 'sol', 'codex', 'fixture', ?, ?, ?, ?)`
				)
				.run(id, endedAt === null ? 'running' : 'finished', startedAt, startedAt, endedAt);
		},
		raise: (id, reason, at, kind = 'alert') => raise(store, { id, reason, at, kind }),
		channel: () => channel(store)
	};
	try {
		await prove(world);
	} finally {
		database.close();
	}
}

function raise(
	store: TrackerPersistenceService,
	{ id, reason, at, kind }: { id: string; reason: string; at: number; kind: string }
) {
	const alert: TrackerWatchdogAlert = {
		id: `${store.node}:${id}:${kind}:${at}`,
		item_id: id,
		host: store.node,
		kind,
		reason,
		identity: `${at}:${reason}`,
		at
	};
	const alerts = { ...readWatchdogAlerts(store), [`${id}:${kind}:${at}`]: alert };
	store.writeMeta({ watchdog_alerts: JSON.stringify(alerts) });
	return alert;
}

function channel(store: TrackerPersistenceService) {
	let now = raisedFrom;
	const sent: TrackerWatchdogAlert[] = [];
	const driver = {
		selectBatch: (alerts: readonly TrackerWatchdogAlert[]) => alerts.slice(0, 1),
		scan: async () => null,
		nudge: async () => false,
		async send(alerts: readonly TrackerWatchdogAlert[]) {
			sent.push(...alerts);
			return true;
		}
	};
	const round = trackerCosRound(store, driver, {
		now: () => now,
		local: () => Object.values(readWatchdogAlerts(store))
	});
	return {
		sent,
		inbox: () => round.alerts().map(({ reason }) => reason),
		async tick(at: number) {
			now = at;
			await round.run(new AbortController().signal, true);
		}
	};
}

/**
 * Build the 29 Nov items, runs and messages as the primary Mac held them at `asOf`. A run or
 * status change after that moment has not happened yet.
 */
export function recordReplayedQueue(world: BacklogWorld, asOf = Infinity): string[] {
	const at = (minutes: number) => raisedFrom + minutes * minute;
	const id = (index: number) => `recorded0${index}`;
	recordedItems.forEach(({ runs }, index) => {
		world.change(id(index), at(-30), { title: `Recorded ${index}`, kind: 'task', status: 'open' });
		for (const [start, end] of runs)
			if (at(start) <= asOf) world.run(id(index), at(start), at(end) <= asOf ? at(end) : null);
	});
	const blocks = recordedItems
		.map(({ blocked }, index) => ({ blocked, index }))
		.filter(({ blocked }) => at(blocked) <= asOf)
		.sort((left, right) => left.blocked - right.blocked);
	for (const { blocked, index } of blocks)
		world.change(id(index), at(blocked), { status: 'blocked', blocked_reason: 'Waiting.' });
	return recordedMessages.map(([item, seconds, length], index) => {
		const reason = `Recorded message ${index + 1}. `.padEnd(length, 'x');
		world.raise(id(item), reason, raisedFrom + seconds * 1000);
		return reason;
	});
}
