import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import {
	detachedCheckAlertKind,
	detachedCheckBlockReason,
	ensureDetachedCheckSchema,
	getDetachedCheck,
	parseDetachedCheckHandoff
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDetachedChecks';
import { recordDetachedCheckHandoff } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDetachedCheckStore';
import { sweepDetachedChecks } from '../../../src/services/projects-sessions/tracker-supervisor-service/detachedCheckRecheck';
import {
	CASE1_REQUEST,
	CASE2_REQUEST,
	case1Reason,
	case2Reason,
	detachedWorld,
	HEAD,
	portReturning,
	REQUEST
} from '../../support/trackerDetachedCheckFixture';

test('both reported wordings parse with their UUID and stay verification-only', () => {
	expect(parseDetachedCheckHandoff(case1Reason)).toEqual({
		requestId: CASE1_REQUEST,
		pr: 2468,
		verificationOnly: true
	});
	expect(parseDetachedCheckHandoff(case2Reason)).toEqual({
		requestId: CASE2_REQUEST,
		pr: 2474,
		verificationOnly: true
	});
	expect(
		parseDetachedCheckHandoff(`Waiting for shared check ${REQUEST} at ${HEAD} on PR #2468`)
	).toEqual({ requestId: REQUEST, pr: 2468, head: HEAD, verificationOnly: true });
	expect(
		parseDetachedCheckHandoff(
			`waiting on shared Harness check ${REQUEST} at ${HEAD} and PR #2474 CI, verification only (no merge authority)`
		)
	).toMatchObject({ requestId: REQUEST, pr: 2474, head: HEAD, verificationOnly: true });
	// Consumers that must stay unmatched: the check-handoff wording and UUID-less mentions.
	expect(
		parseDetachedCheckHandoff(
			`waiting on Chief of Staff shared-check handoff (lease-lost) for ${HEAD}`
		)
	).toBeUndefined();
	expect(
		parseDetachedCheckHandoff('waiting on shared check results and Hub typecheck')
	).toBeUndefined();
	expect(parseDetachedCheckHandoff(`shared check ${REQUEST} passed`)).toBeUndefined();
});

test('the canonical verification-only block reason round-trips through the parser', () => {
	const reason = detachedCheckBlockReason({
		requestId: REQUEST,
		pr: 2474,
		owner: 'Chief of Staff',
		verificationOnly: true
	});
	expect(reason).toContain('no merge authority');
	expect(parseDetachedCheckHandoff(reason)).toEqual({
		requestId: REQUEST,
		pr: 2474,
		owner: 'Chief of Staff',
		verificationOnly: true
	});
});

test('repro: both wordings open no retro on block or run-exit reports and backfill a pending record', async () => {
	const w = detachedWorld();
	for (const [id, reason] of [
		['case0001', case1Reason],
		['case0002', case2Reason]
	] as const) {
		w.seed(id);
		await w.act(id, 'start');
		await w.act(id, 'block', { reason });
		// The block transition and the run-exit report (a second stall identity) share one cause.
		w.stall(id, reason, '4997');
		w.stall(id, reason, '4998');
		expect(await w.childrenOf(id)).toEqual([]);
		expect(w.alertsFor(id, 'session-stall')).toEqual([]);
	}
	const port = portReturning(async () => ({ shared: 'pending' }));
	const outcomes = await sweepDetachedChecks(w.store, port, { now: w.now });
	expect(outcomes.map(({ itemId, action }) => ({ itemId, action }))).toEqual([
		{ itemId: 'case0001', action: 'waiting' },
		{ itemId: 'case0002', action: 'waiting' }
	]);
	expect(getDetachedCheck(w.store.database, 'case0001')).toMatchObject({
		request_id: CASE1_REQUEST,
		pr: 2468,
		verification_only: 1,
		state: 'waiting'
	});
	expect(getDetachedCheck(w.store.database, 'case0002')).toMatchObject({
		request_id: CASE2_REQUEST,
		pr: 2474,
		verification_only: 1,
		state: 'waiting'
	});
	expect(await w.childrenOf('case0002')).toEqual([]);
});

test('gates pend independently: one passed gate never wakes while the other is pending', async () => {
	const w = detachedWorld();
	w.seed('gates001');
	recordDetachedCheckHandoff(
		w.store,
		{
			itemId: 'gates001',
			owner: 'Chief of Staff',
			requestId: REQUEST,
			repo: 'dafuga/harness',
			pr: 2474,
			head: HEAD,
			verificationOnly: true
		},
		w.now()
	);
	const sharedPassed = portReturning(async () => ({
		shared: 'passed' as const,
		github: { state: 'pending' as const, head: HEAD }
	}));
	expect((await sweepDetachedChecks(w.store, sharedPassed, { now: w.now }))[0].action).toBe(
		'waiting'
	);
	const githubPassed = portReturning(async () => ({
		shared: 'pending' as const,
		github: { state: 'passed' as const, head: HEAD }
	}));
	expect((await sweepDetachedChecks(w.store, githubPassed, { now: w.now }))[0].action).toBe(
		'waiting'
	);
	expect(await w.get('gates001')).toMatchObject({ status: 'blocked' });
	expect(w.alertsFor('gates001', detachedCheckAlertKind)).toEqual([]);
});

test('an older schema gains the verification_only column without losing rows', () => {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	database.exec(`CREATE TABLE tracker_detached_checks (
		item_id TEXT PRIMARY KEY, owner TEXT NOT NULL, repo TEXT, pr INTEGER, head TEXT,
		request_id TEXT NOT NULL, queue_host TEXT, queue_home TEXT, github_run TEXT,
		state TEXT NOT NULL DEFAULT 'waiting', recheck_at INTEGER, last_wakeup_key TEXT,
		last_alert_key TEXT, created_at INTEGER NOT NULL, updated_at INTEGER NOT NULL
	)`);
	database
		.prepare(
			`INSERT INTO tracker_detached_checks(item_id, owner, request_id, created_at, updated_at)
			VALUES ('legacy01', 'Chief of Staff', ?, 1, 1)`
		)
		.run(REQUEST);
	ensureDetachedCheckSchema(database);
	ensureDetachedCheckSchema(database);
	const row = database
		.prepare('SELECT verification_only FROM tracker_detached_checks WHERE item_id = ?')
		.get('legacy01') as { verification_only: number };
	expect(row.verification_only).toBe(0);
});
