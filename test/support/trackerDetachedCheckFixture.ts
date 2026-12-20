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
export const CASE1_REQUEST = '7d0a3ec8-27c1-44d1-8b9b-f150c93cfa98';
export const case1Reason = `Waiting for shared check ${CASE1_REQUEST} on PR #2468`;
export const CASE2_REQUEST = '8e4d6352-a8db-458f-9d84-507936be3856';
export const case2Reason = `waiting on shared Harness check ${CASE2_REQUEST} and PR #2474 CI`;

export function detachedWorld(start = Date.parse('2026-12-19T19:05:00Z')) {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	ensureTrackerRunSchema(database);
	let now = start;
	const runtime = stallRetroRuntime(database, () => now);
	const { store, items } = runtime;
	const seed = (id: string) =>
		store.appendLocal({
			itemId: id,
			fields: {
				title: `Item ${id}`,
				kind: 'task',
				project: 'harness',
				computer: 'daniel-primary-mbp'
			}
		});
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
		seed,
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

export type DetachedWorld = ReturnType<typeof detachedWorld>;

export function portReturning(
	inspect: DetachedCheckPort['inspect'],
	extra: Partial<DetachedCheckPort> = {}
): DetachedCheckPort {
	return { inspect: vi.fn(inspect), ...extra };
}
