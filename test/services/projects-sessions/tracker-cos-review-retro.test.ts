import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { stallAlertKind, trackerStallFields } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerStallEvents';
import {
	cosReviewWaitAlertKind,
	sweepCosReviewWaits
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosReviewWaits';
import { recordLiveTmuxSessions } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerExpectedWait';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { stallRetroRuntime } from '../../support/trackerStallRetrosFixture';

// Fixture r3bvyj / parent 8411t96ca1 run 5275: BuildFlexity PR #3055 opened, then
// Chief of Staff blocked the item for review in session cos-0e5b5r retaining the
// merge. The hub filed retro 486ba30eeb 14 ms after that free-text block.
const EXACT = 'CoS: review by cos-0e5b5r, then CoS merges';
const REVIEWER = '0e5b5r8cqs';

function world() {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	let now = Date.UTC(2026, 11, 24, 5, 32, 57);
	const runtime = stallRetroRuntime(db, () => now);
	const { store, items } = runtime;
	const seed = (id: string) =>
		store.appendLocal({
			itemId: id,
			fields: {
				title: `Task ${id}`,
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
		(await (
			await items.handle(new Request(`http://tracker.fixture/items?status=all&parent=${id}`))
		).json()) as { id: string; title: string }[];
	const alertsFor = (id: string, kind: string) =>
		Object.values(readWatchdogAlerts(store)).filter(
			(alert) => alert.item_id === id && alert.kind === kind
		);
	const stall = (id: string, kind: string, reason: string, identity: string) =>
		store.appendLocal({ itemId: id, fields: trackerStallFields(kind, reason, identity) });
	const liveReviewer = () =>
		recordLiveTmuxSessions(store, [], [{ session: 'cos-0e5b5r' }], now);
	return {
		store,
		seed,
		act,
		get,
		childrenOf,
		alertsFor,
		stall,
		liveReviewer,
		now: () => now,
		tick: (ms: number) => (now += ms)
	};
}

test('exact CoS review block carries owner and recheck, and neither the status update nor the run receipt retros while review is active', async () => {
	const w = world();
	w.seed(REVIEWER);
	w.seed('cosrev0001');
	w.liveReviewer();
	await w.act('cosrev0001', 'block', { reason: EXACT });
	const item = await w.get('cosrev0001');
	expect(item).toMatchObject({ status: 'blocked', blocked_reason: EXACT, blocked_owner: 'Chief of Staff' });
	expect(Date.parse(item.blocked_recheck_at)).toBeGreaterThan(w.now());
	// Dispatcher receipt twin: the blocked run exit carrying the same reason.
	w.stall('cosrev0001', 'blocked', EXACT, '5275');
	expect(await w.childrenOf('cosrev0001')).toEqual([]);
	expect(await w.alertsFor('cosrev0001', stallAlertKind)).toEqual([]);
	expect(await w.alertsFor('cosrev0001', cosReviewWaitAlertKind)).toEqual([]);
});

test('a replicated free-text CoS review block with a live reviewer session creates no retro', async () => {
	const w = world();
	w.seed(REVIEWER);
	w.seed('cosrev0002');
	w.liveReviewer();
	w.store.appendLocal({
		itemId: 'cosrev0002',
		fields: { status: 'blocked', blocked_reason: EXACT }
	});
	expect(await w.childrenOf('cosrev0002')).toEqual([]);
	expect(await w.alertsFor('cosrev0002', stallAlertKind)).toEqual([]);
	expect(await w.alertsFor('cosrev0002', cosReviewWaitAlertKind)).toEqual([]);
});

test('a CoS review block with missing ownership alerts Chief of Staff once instead of a retro', async () => {
	const w = world();
	w.seed(REVIEWER);
	w.seed('cosrev0003');
	w.store.appendLocal({
		itemId: 'cosrev0003',
		fields: { status: 'blocked', blocked_reason: EXACT }
	});
	w.stall('cosrev0003', 'blocked', EXACT, '5276');
	expect(await w.childrenOf('cosrev0003')).toEqual([]);
	expect(await w.alertsFor('cosrev0003', stallAlertKind)).toEqual([]);
	const alerts = await w.alertsFor('cosrev0003', cosReviewWaitAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('Chief of Staff');
	expect(alerts[0].reason).toContain('cos-0e5b5r');
});

test('an expired CoS review recheck alerts once instead of a retro, on the block and its receipt twin', async () => {
	const w = world();
	w.seed(REVIEWER);
	w.seed('cosrev0004');
	await w.act('cosrev0004', 'block', {
		reason: EXACT,
		owner: 'Chief of Staff',
		recheck: new Date(w.now() - 60_000).toISOString()
	});
	w.stall('cosrev0004', 'blocked', EXACT, '5277');
	expect(await w.childrenOf('cosrev0004')).toEqual([]);
	expect(await w.alertsFor('cosrev0004', stallAlertKind)).toEqual([]);
	const alerts = await w.alertsFor('cosrev0004', cosReviewWaitAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('Chief of Staff');
	expect(alerts[0].reason).toContain('cos-0e5b5r');
});

test('the sweep alerts once when a CoS review recheck expires with no new stall event', async () => {
	const w = world();
	w.seed(REVIEWER);
	w.seed('cosrev0005');
	w.liveReviewer();
	await w.act('cosrev0005', 'block', { reason: EXACT });
	expect(await w.alertsFor('cosrev0005', cosReviewWaitAlertKind)).toEqual([]);
	w.tick(2 * 60 * 60_000 + 1_000);
	sweepCosReviewWaits(w.store, w.now());
	sweepCosReviewWaits(w.store, w.now());
	expect(await w.childrenOf('cosrev0005')).toEqual([]);
	const alerts = await w.alertsFor('cosrev0005', cosReviewWaitAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('Chief of Staff');
});

test('a structured wait on the reviewer item creates no retro while the reviewer session is live', async () => {
	const w = world();
	w.seed(REVIEWER);
	w.seed('cosrev0006');
	w.liveReviewer();
	const future = new Date(w.now() + 60 * 60_000).toISOString();
	await w.act('cosrev0006', 'block', {
		reason: 'waiting on 0e5b5r',
		on: '0e5b5r',
		owner: 'Chief of Staff',
		recheck: future
	});
	w.stall('cosrev0006', 'blocked', 'waiting on 0e5b5r', '5278');
	expect(await w.childrenOf('cosrev0006')).toEqual([]);
	expect(await w.alertsFor('cosrev0006', stallAlertKind)).toEqual([]);
});

test('an unexplained block still creates a retro and no CoS review alert', async () => {
	const w = world();
	w.seed('cosrev0007');
	await w.act('cosrev0007', 'block', { reason: 'build failed with unhandled exception' });
	expect(await w.childrenOf('cosrev0007')).toHaveLength(1);
	expect(await w.alertsFor('cosrev0007', stallAlertKind)).toHaveLength(1);
	expect(await w.alertsFor('cosrev0007', cosReviewWaitAlertKind)).toEqual([]);
});

test('a CoS merge note without a pending review still creates a retro', async () => {
	const w = world();
	w.seed('cosrev0008');
	await w.act('cosrev0008', 'block', { reason: 'CoS: build failed, then CoS merges' });
	expect(await w.childrenOf('cosrev0008')).toHaveLength(1);
	expect(await w.alertsFor('cosrev0008', cosReviewWaitAlertKind)).toEqual([]);
});
