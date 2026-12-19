import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { trackerRunSchema } from '../../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerHubMessageDelivery } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHubMessages';
import type { TrackerWatchdogPort } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchdogPort.types';
import { hubSessionMessages } from '../../../src/utils/projects-sessions/hubSessionMessages';

/**
 * A run-scoped handoff whose run ends before (or during) delivery is never sent to another
 * session and never receipted delivered to a terminal run. It surfaces to Chief of Staff
 * without its text and survives on its item for the successor (regression: ddzf58j2n2).
 */
let database: DatabaseSync;
let store: TrackerPersistenceService;
let items: TrackerItemReadRepository;
let api: TrackerLocalApiService;
let now: number;
const node = 'fixture-mac';
const uuid = '1a2b3c4d-0000-4000-8000-000000000001';
const signal = new AbortController().signal;

beforeEach(() => {
	now = Date.UTC(2026, 10, 26, 17);
	database = new DatabaseSync(':memory:');
	store = new TrackerPersistenceService(database, node, { now: () => now });
	database.exec(trackerRunSchema);
	items = new TrackerItemReadRepository(database);
	api = new TrackerLocalApiService(store, items, {
		now: () => now,
		runs: new TrackerRunReadRepository(database, node)
	});
});

afterEach(() => database.close());

function request(path: string, payload?: object, actor = 'Daniel via Hub') {
	return api.handle(
		new Request(`http://127.0.0.1:7701${path}`, {
			method: 'POST',
			headers: { 'x-tracker-as': actor },
			body: JSON.stringify(payload ?? {})
		})
	);
}

async function task(title = 'Fixture session task') {
	return (await (await request('/items', { title, agent: 'harbor' })).json()).id as string;
}

function run(id: number, itemId: string, tmux = `auto-${itemId}-r${id}`) {
	database
		.prepare(
			`INSERT INTO runs(id,item_id,rung,cli,model,state,queued_at,started_at,ended_at,tmux)
			 VALUES (?,?,'sonnet','claude','claude-sonnet-5-5','running',?,?,NULL,?)`
		)
		.run(id, itemId, now, now, tmux);
}

function thread(itemId: string) {
	return hubSessionMessages(items.getStored(itemId).notes_log);
}

function port(result: 'delivered' | 'busy' | 'missing' | 'unsubmitted' = 'delivered') {
	const deliver = vi.fn(async (_input: { observeOnly?: boolean }) => result);
	const driver: TrackerWatchdogPort = {
		scan: async () => [],
		nudge: async () => false,
		send: async () => false,
		deliver
	};
	return { driver, deliver };
}

test('handoffs to a run that ended before delivery surface to Chief of Staff without their text', async () => {
	const itemId = await task();
	run(7, itemId);
	const first = await (
		await request('/messages', {
			id: uuid,
			target: { item: itemId, node, run: 7 },
			text: 'take over the prototype folder now'
		})
	).json();
	const second = await (
		await request('/messages', {
			id: '9f9f9f9f-0000-4000-8000-000000000002',
			target: { item: itemId, node, run: 7 },
			text: 'the folder is yours again, tests pass'
		})
	).json();
	// The run hard-stops (context handoff) before the next delivery poll, as run 4820 did.
	database.prepare(`UPDATE runs SET state = 'finished', ended_at = ? WHERE id = 7`).run(now);
	const { driver, deliver } = port();
	await trackerHubMessageDelivery({ store, driver, now: () => now })(signal);
	expect(deliver).not.toHaveBeenCalled();
	expect(thread(itemId)).toMatchObject([
		{ id: first.id, status: 'refused' },
		{ id: second.id, status: 'refused' }
	]);
	const alerts = JSON.parse(store.getMeta('watchdog_alerts') ?? '{}') as Record<
		string,
		{ kind: string; identity: string; reason: string }
	>;
	const paneAlerts = Object.values(alerts).filter(({ kind }) => kind === 'pane-delivery');
	expect(paneAlerts.map(({ identity }) => identity).sort()).toEqual([first.id, second.id].sort());
	for (const alert of paneAlerts) {
		expect(alert.reason).toContain(itemId);
		expect(alert.reason).not.toContain('prototype folder');
		expect(alert.reason).not.toContain('yours again');
	}
});

test('a run ending between send and delivery confirmation is not receipted delivered', async () => {
	const itemId = await task();
	run(7, itemId);
	const { id } = await (
		await request('/messages', {
			id: uuid,
			target: { item: itemId, node, run: 7 },
			text: 'handed off while you were finishing'
		})
	).json();
	const deliver = vi.fn(async () => {
		database.prepare(`UPDATE runs SET state = 'finished', ended_at = ? WHERE id = 7`).run(now);
		return 'delivered' as const;
	});
	const driver: TrackerWatchdogPort = {
		scan: async () => [],
		nudge: async () => false,
		send: async () => false,
		deliver
	};
	await trackerHubMessageDelivery({ store, driver, now: () => now })(signal);
	expect(deliver).toHaveBeenCalledOnce();
	expect(thread(itemId)).toMatchObject([
		{ id, status: 'refused', reason: expect.stringContaining('has ended') }
	]);
	expect(store.getMeta('watchdog_alerts') ?? '').toContain('pane-delivery');
	expect(store.getMeta('watchdog_alerts') ?? '').not.toContain('handed off while');
});
