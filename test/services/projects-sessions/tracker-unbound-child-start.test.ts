import { DatabaseSync } from 'node:sqlite';
import { expect, test, vi } from 'vitest';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerSessionItemPrefix } from '../../../src/services/projects-sessions/tracker-local-api-service/trackerLocalItemMutation';
import {
	applyTrackerSessionHealth,
	readTrackerSessionHealth
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealthRuntime';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import type { WatchdogPane } from '../../../src/services/projects-sessions/WatchdogPaneService.types';
import type { TrackerWatchdogLaunch } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerSessionHealth.types';
import type { World } from './tracker-unbound-child-start.types';

const host = 'fixture-mac';
const now = Date.UTC(2026, 11, 20, 12);
const signal = new AbortController().signal;
const parentId = 'parentmain';
const parentRunId = 42;

function startWorld(storeNow: () => number, chiefReview = true) {
	const database = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(
		database,
		host,
		chiefReview ? { now: storeNow, chiefReview: 'local' } : { now: storeNow }
	);
	new TrackerDispatchRepository(store, { now: storeNow });
	const items = new TrackerItemReadRepository(database, storeNow);
	const api = new TrackerLocalApiService(store, items, {
		now: storeNow,
		planLaunch: (fields) => fields,
		runs: new TrackerRunReadRepository(database, host)
	});
	const request = (path: string, payload?: object) =>
		api.handle(
			new Request(`http://127.0.0.1:7700${path}`, {
				method: 'POST',
				headers: { 'x-tracker-as': 'fixture-actor' },
				body: JSON.stringify(payload ?? {})
			})
		);
	return { database, store, items, request };
}

const agedWorld = () => startWorld(() => now - 720_000, false);

async function createChild(request: World['request'], title: string, fields: object = {}) {
	const created = await request('/items', { title, ...fields });
	expect(created.status).toBe(201);
	return ((await created.json()) as { id: string }).id;
}

function seedRun(database: DatabaseSync, id: number, itemId: string, tmux: string) {
	database
		.prepare(
			"INSERT INTO runs (id,item_id,auto_token,attempt,rung,cli,model,state,tmux,queued_at,started_at) VALUES (?,?, 'tok',1,'ember','muse','muse-ember-1.1','running',?,?,?)"
		)
		.run(id, itemId, tmux, now - 60_000, now - 60_000);
}

const pane = (name: string): WatchdogPane =>
	({ name, key: name, live: true }) as unknown as WatchdogPane;

const unboundAlerts = (store: TrackerPersistenceService) =>
	Object.values(readWatchdogAlerts(store)).filter(({ kind }) => kind === 'unbound-start');

async function tick(world: World, launch: TrackerWatchdogLaunch, itemId: string) {
	const rows = world.items.list();
	const issues = readTrackerSessionHealth(world.store, rows, { panes: [], now }).filter(
		({ item_id }) => item_id === itemId
	);
	await applyTrackerSessionHealth(world.store, issues, { now, items: rows, launch }, signal);
	return world.items.getStored(itemId);
}

test('start refuses an unbound child without a run, brief, or session binding', async () => {
	const { database, items, request } = startWorld(() => now);
	try {
		const child = await createChild(request, 'Lonely child task');
		const refused = await request(`/items/${child}/start`, {});
		expect(refused.status).toBe(409);
		expect(await refused.json()).toMatchObject({
			error: expect.stringContaining('no managed run, launch brief, or manual session')
		});
		expect(items.getStored(child).status).toBe('open');
		const bogus = await request(`/items/${child}/start`, { session_run: '999' });
		expect(bogus.status).toBe(409);
		expect(items.getStored(child).status).toBe('open');
	} finally {
		database.close();
	}
});

test('start accepts a launchable brief, a managed run, and a recorded manual session', async () => {
	const { database, store, items, request } = startWorld(() => now);
	try {
		const briefed = await createChild(request, 'Briefed widget repair', {
			notes: 'Resume brief: do the next step.'
		});
		expect((await request(`/items/${briefed}/start`, {})).status).toBe(200);
		expect(items.getStored(briefed).status).toBe('in_progress');
		expect((await request(`/items/${briefed}/start`, {})).status).toBe(200);
		const managed = await createChild(request, 'Managed gearbox inspection');
		seedRun(database, 7, managed, `auto-${managed}-r7`);
		expect((await request(`/items/${managed}/start`, { session_run: '7' })).status).toBe(200);
		store.appendLocal({
			itemId: parentId,
			fields: { title: 'Parent task', status: 'in_progress', kind: 'task', computer: host }
		});
		seedRun(database, parentRunId, parentId, `auto-${parentId}-r${parentRunId}`);
		const bound = await createChild(request, 'Bound conveyor audit');
		const started = await request(`/items/${bound}/start`, { session_run: String(parentRunId) });
		expect(started.status).toBe(200);
		expect(store.getMeta(`${trackerSessionItemPrefix}${parentRunId}:${bound}`)).toBe(bound);
		const issues = readTrackerSessionHealth(store, items.list(), {
			panes: [pane(`auto-${parentId}-r${parentRunId}`)],
			now
		});
		expect(issues.filter(({ item_id }) => item_id === bound)).toEqual([]);
	} finally {
		database.close();
	}
});

test('watchdog surfaces an unbound in-progress item to Chief of Staff once and launches nothing', async () => {
	const world = agedWorld();
	const { database, store } = world;
	const child = 'unbound001';
	try {
		store.appendLocal({
			itemId: child,
			fields: { title: 'Legacy unbound child', status: 'in_progress', kind: 'task', computer: host }
		});
		const launch = vi.fn(async () => ({ status: 'ignored' as const, reason: 'fixture' }));
		const blocked = await tick(world, launch, child);
		expect(blocked.status).toBe('blocked');
		expect(blocked.blocked_reason).toBe('No launch brief is available');
		expect(launch).not.toHaveBeenCalled();
		const alerts = unboundAlerts(store);
		expect(alerts).toHaveLength(1);
		expect(alerts[0]).toMatchObject({ item_id: child });
		expect(alerts[0]?.reason).toContain('Chief of Staff');
		expect(alerts[0]?.reason).toContain(child);
		expect(blocked.notes_log.map(({ text }) => text)).toContain(
			'Tracker recovery held: No launch brief is available'
		);
		await tick(world, launch, child);
		expect(launch).not.toHaveBeenCalled();
		expect(unboundAlerts(store)).toHaveLength(1);
		const heldNotes = world.items
			.getStored(child)
			.notes_log.filter(({ text }) => text.startsWith('Tracker recovery held:'));
		expect(heldNotes).toHaveLength(1);
	} finally {
		database.close();
	}
});

test('watchdog relaunches a briefed item once without a duplicate launch', async () => {
	const world = agedWorld();
	const { database, store } = world;
	const child = 'briefed0001';
	try {
		store.appendLocal({
			itemId: child,
			fields: {
				title: 'Briefed child',
				status: 'in_progress',
				kind: 'task',
				computer: host,
				notes: 'Resume brief: continue from the checkpoint.'
			}
		});
		const launch = vi.fn(async () => ({ status: 'held' as const, reason: 'fixture hold' }));
		await tick(world, launch, child);
		expect(launch).toHaveBeenCalledOnce();
		await tick(world, launch, child);
		expect(launch).toHaveBeenCalledOnce();
		expect(world.items.getStored(child).status).toBe('in_progress');
	} finally {
		database.close();
	}
});

test('watchdog keeps an intentional hold quiet: no CoS alert and no launch', async () => {
	const world = agedWorld();
	const { database, store } = world;
	const child = 'heldchild1';
	try {
		store.appendLocal({
			itemId: child,
			fields: {
				title: 'Held child',
				status: 'in_progress',
				kind: 'task',
				computer: host,
				needs_daniel: 1,
				question: 'Blocked: Cannot proceed without Daniel approving the release.'
			}
		});
		const launch = vi.fn(async () => ({ status: 'ignored' as const, reason: 'fixture' }));
		const blocked = await tick(world, launch, child);
		expect(blocked.status).toBe('blocked');
		expect(blocked.blocked_reason).toContain('Blocked: Cannot proceed');
		expect(launch).not.toHaveBeenCalled();
		expect(unboundAlerts(store)).toEqual([]);
	} finally {
		database.close();
	}
});
