import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { trackerStallFields } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import { dependencyWaitAlertKind } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { releaseTrackerDependencies } from '../../../src/services/projects-sessions/tracker-supervisor-service/releaseTrackerDependencies';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';

const UP = 'upstrm01';
const DOWN = 'downstrm9';

function world() {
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

test('an explicit dependency block on a missing upstream alerts its owner once and creates no retro', async () => {
	const w = world();
	w.seed(DOWN, 'Daniel');
	const reason = 'waiting on missing9x';
	await w.act(DOWN, 'block', { reason });
	// The run-exit report is the twin of the block transition: same cause, new identity.
	w.stall(DOWN, 'blocked', reason, '9101');
	expect(await w.childrenOf(DOWN)).toEqual([]);
	expect(w.alertsFor(DOWN, 'session-stall')).toEqual([]);
	const alerts = w.alertsFor(DOWN, dependencyWaitAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('missing9x');
	expect(alerts[0].reason).toContain('Daniel');
});

test('a structured dependency block on a missing upstream routes to its blocked owner once', async () => {
	const w = world();
	w.seed(DOWN);
	await w.act(DOWN, 'block', {
		reason: 'waiting on missing9x',
		on: 'missing9x',
		owner: 'Chief of Staff'
	});
	w.stall(DOWN, 'blocked', 'waiting on missing9x', '9102');
	w.tick(10 * 60_000);
	w.stall(DOWN, 'blocked', 'waiting on missing9x', '9103');
	expect(await w.childrenOf(DOWN)).toEqual([]);
	const alerts = w.alertsFor(DOWN, dependencyWaitAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('Chief of Staff');
});

test('a run-exit report processed after the dependency released creates no retro', async () => {
	const w = world();
	w.seed(UP);
	w.seed(DOWN);
	await w.act(DOWN, 'block', { reason: `waiting on ${UP}` });
	await w.act(UP, 'done', { note: 'promotion verified' });
	releaseTrackerDependencies(w.store);
	expect(await w.get(DOWN)).toMatchObject({ status: 'in_progress' });
	w.stall(DOWN, 'blocked', `waiting on ${UP}`, '9104');
	expect(await w.childrenOf(DOWN)).toEqual([]);
	expect(w.alertsFor(DOWN, 'session-stall')).toEqual([]);
});

test('an unexplained blocked run still creates a retro', async () => {
	const w = world();
	w.seed(DOWN);
	await w.act(DOWN, 'block', { reason: 'The deployed gate failed twice.' });
	expect(await w.childrenOf(DOWN)).toMatchObject([{ title: expect.stringContaining('Retro:') }]);
});
