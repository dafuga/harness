import { TrackerMachineRepository } from '../../src/repositories/projects-sessions/TrackerMachineRepository';
import { resourceSample } from './trackerMachineFixture';
import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, vi } from 'vitest';
import { expect } from '../verificationExpect';
import { ensureTrackerRunSchema } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/trackerRunSchema';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { trackerStallFields } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import type { DetachedCheckPort } from '../../src/services/projects-sessions/tracker-supervisor-service/detachedCheck.types';
import { stallRetroRuntime } from './trackerStallRetrosFixture';

export const REQUEST = '318950e9-9117-4caf-b2e3-b3847c176837';
export const HEAD = '6da33ccb16bcbe70b5b51530fb12eb82b77f4bd5';
export const HEAD2 = 'b'.repeat(40);
export const hour = 60 * 60_000;
export const handoffReason = `waiting on shared check ${REQUEST} and GitHub checks for PR #2354, then Chief of Staff merge`;

function seedItem(store: ReturnType<typeof stallRetroRuntime>['store'], id: string) {
	return store.appendLocal({
		itemId: id,
		fields: {
			title: `Item ${id}`,
			notes: 'Launch brief',
			kind: 'task',
			project: 'harness',
			computer: 'daniel-primary-mbp'
		}
	});
}

export function detachedWorld(start = Date.parse('2026-12-19T19:05:00Z')) {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	ensureTrackerRunSchema(database);
	let now = start;
	const runtime = stallRetroRuntime(database, () => now);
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
	const get = async (id: string) =>
		(await items.handle(new Request(`http://tracker.fixture/items/${id}`))).json();
	const childrenOf = async (id: string) =>
		(
			await items.handle(new Request(`http://tracker.fixture/items?status=all&parent=${id}`))
		).json();
	const alertsFor = (id: string, kind: string) =>
		Object.values(readWatchdogAlerts(store)).filter(
			(alert) => alert.item_id === id && alert.kind === kind
		);
	const stall = (id: string, reason: string, identity = '4909') =>
		store.appendLocal({ itemId: id, fields: trackerStallFields('blocked', reason, identity) });
	return {
		store,
		report(node: string) {
			new TrackerMachineRepository(database).record(node, resourceSample(now), now);
		},
		seed: (id: string) => seedItem(store, id),
		act,
		get,
		childrenOf,
		alertsFor,
		stall,
		now: () => now,
		advance: (ms: number) => {
			now += ms;
		}
	};
}

export type { DetachedWorld } from './trackerDetachedCheckFixture.types';

export function portReturning(
	inspect: DetachedCheckPort['inspect'],
	extra: Partial<DetachedCheckPort> = {}
): DetachedCheckPort {
	return { inspect: vi.fn(inspect), ...extra };
}
