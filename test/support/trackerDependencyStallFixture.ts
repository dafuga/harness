import { DatabaseSync } from 'node:sqlite';
import { onTestFinished } from 'vitest';
import { expect } from '../verificationExpect';
import { trackerStallFields } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { stallRetroRuntime } from './trackerStallRetrosFixture';

export function world() {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	let now = Date.UTC(2026, 11, 20, 4, 0, 0);
	const runtime = stallRetroRuntime(database, () => now);
	const { store, items } = runtime;
	const seed = (id: string, owner?: string) =>
		store.appendLocal({
			itemId: id,
			fields: {
				title: id,
				kind: 'task',
				project: 'harness',
				computer: 'daniel-primary-mbp',
				...(owner ? { owner } : {})
			}
		});
	const act = async (
		id: string,
		verb: string,
		body?: object,
		actor = 'Chief of Staff',
		status = 200
	) => {
		const response = await items.handle(
			new Request(`http://tracker.fixture/items/${id}/${verb}`, {
				method: 'POST',
				headers: { 'x-tracker-as': actor },
				body: JSON.stringify(body ?? {})
			})
		);
		expect(response.status, `${verb} ${id}`).toBe(status);
		return response.json();
	};
	const childrenOf = async (id: string) =>
		(
			await items.handle(new Request(`http://tracker.fixture/items?status=all&parent=${id}`))
		).json();
	const alertsFor = (id: string, kind: string) =>
		Object.values(readWatchdogAlerts(store)).filter(
			(alert) => alert.item_id === id && alert.kind === kind
		);
	const stall = (id: string, kind: string, reason: string, identity: string) =>
		store.appendLocal({ itemId: id, fields: trackerStallFields(kind, reason, identity) });
	const get = async (id: string) =>
		(await items.handle(new Request(`http://tracker.fixture/items/${id}`))).json();
	return { store, seed, act, get, childrenOf, alertsFor, stall, tick: (ms: number) => (now += ms) };
}

export const productionReason =
	'waiting for production PR ack-review | #3265 ' +
	'a'.repeat(40) +
	' | Reviewer | 2026-12-20T05:00:00.000Z | Platforms | 2026-12-20T06:00:00Z | deploy access denied on MacBookPro.home';
