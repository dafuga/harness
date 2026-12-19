import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import {
	detachedCheckAlertKind,
	getDetachedCheck,
	parseDetachedCheckHandoff
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDetachedChecks';
import { recordDetachedCheckHandoff } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDetachedCheckStore';
import { sweepDetachedChecks } from '../../../src/services/projects-sessions/tracker-supervisor-service/detachedCheckRecheck';
import {
	inspectSharedQueue,
	parseDetachedGitHubChecks
} from '../../../src/services/projects-sessions/tracker-supervisor-service/detachedCheckPort';
import {
	detachedWorld,
	handoffReason,
	HEAD,
	hour,
	portReturning,
	REQUEST
} from '../../support/trackerDetachedCheckFixture';

test('repro: a detached handoff creates no retro from the block or the run-exit report', async () => {
	const w = detachedWorld();
	w.seed('detached01');
	await w.act('detached01', 'start');
	await w.act('detached01', 'block', { reason: handoffReason });
	w.stall('detached01', handoffReason);
	expect(await w.childrenOf('detached01')).toEqual([]);
	expect(w.alertsFor('detached01', 'session-stall')).toEqual([]);
	expect(parseDetachedCheckHandoff(handoffReason)).toEqual({
		requestId: REQUEST,
		pr: 2354,
		owner: 'Chief of Staff'
	});
	expect(parseDetachedCheckHandoff('The deployed gate failed twice.')).toBeUndefined();
	const outcomes = await sweepDetachedChecks(w.store, undefined, { now: w.now });
	expect(outcomes[0]).toMatchObject({ itemId: 'detached01', action: 'waiting' });
	expect(getDetachedCheck(w.store.database, 'detached01')).toMatchObject({
		request_id: REQUEST,
		pr: 2354,
		owner: 'Chief of Staff',
		state: 'waiting'
	});
	expect(await w.childrenOf('detached01')).toEqual([]);
});

test('transition reports for one cause are reported once', async () => {
	const w = detachedWorld();
	w.seed('transit01');
	await w.act('transit01', 'start');
	const blocker = 'The deployed gate failed twice. Waiting for the replay window.';
	await w.act('transit01', 'block', { reason: blocker });
	w.stall('transit01', blocker);
	const children = await w.childrenOf('transit01');
	expect(children).toHaveLength(1);
	const stallNotes = children[0].notes_log.filter(({ text }: { text: string }) =>
		text.includes('Stall cause')
	);
	expect(stallNotes).toHaveLength(1);
});

test('a detached request pending past its recheck alerts once and never retros', async () => {
	const w = detachedWorld();
	w.seed('stale001');
	recordDetachedCheckHandoff(
		w.store,
		{
			itemId: 'stale001',
			owner: 'Chief of Staff',
			requestId: REQUEST,
			pr: 2354,
			head: HEAD,
			recheckAt: w.now() + hour
		},
		w.now()
	);
	const port = portReturning(async () => ({ shared: 'pending' }));
	expect((await sweepDetachedChecks(w.store, port, { now: w.now }))[0].action).toBe('waiting');
	expect(w.alertsFor('stale001', detachedCheckAlertKind)).toEqual([]);
	w.advance(hour + 60_000);
	expect((await sweepDetachedChecks(w.store, port, { now: w.now }))[0].action).toBe('stale');
	await sweepDetachedChecks(w.store, port, { now: w.now });
	const alerts = w.alertsFor('stale001', detachedCheckAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('stale');
	expect(alerts[0].reason).toContain(REQUEST);
	expect(await w.childrenOf('stale001')).toEqual([]);
});

test('a failed detached check alerts once, stays blocked, and creates no retro', async () => {
	const w = detachedWorld();
	w.seed('failed01');
	recordDetachedCheckHandoff(
		w.store,
		{ itemId: 'failed01', owner: 'Chief of Staff', requestId: REQUEST, pr: 2354, head: HEAD },
		w.now()
	);
	const port = portReturning(async () => ({ shared: 'failed' }));
	expect((await sweepDetachedChecks(w.store, port, { now: w.now }))[0].action).toBe('failed');
	await sweepDetachedChecks(w.store, port, { now: w.now });
	w.stall('failed01', handoffReason);
	const alerts = w.alertsFor('failed01', detachedCheckAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('failed');
	expect(await w.get('failed01')).toMatchObject({ status: 'blocked' });
	expect(await w.childrenOf('failed01')).toEqual([]);
	expect(getDetachedCheck(w.store.database, 'failed01')?.state).toBe('failed');
});

test('recording a handoff requires an owner, a request ID, and a pinned head shape', async () => {
	const w = detachedWorld();
	w.seed('valid001');
	expect(() =>
		recordDetachedCheckHandoff(w.store, { itemId: 'valid001', owner: ' ', requestId: REQUEST })
	).toThrow('tracked owner');
	expect(() =>
		recordDetachedCheckHandoff(w.store, {
			itemId: 'valid001',
			owner: 'Chief of Staff',
			requestId: 'nope'
		})
	).toThrow('request ID');
	expect(() =>
		recordDetachedCheckHandoff(w.store, {
			itemId: 'valid001',
			owner: 'Chief of Staff',
			requestId: REQUEST,
			head: 'short'
		})
	).toThrow('pinned head');
});

test('default port reads the local shared queue and parses GitHub rollups', async () => {
	const home = mkdtempSync(join(tmpdir(), 'n7x0tr-queue-'));
	onTestFinished(() => rmSync(home, { recursive: true, force: true }));
	const db = new DatabaseSync(join(home, 'queue.sqlite'));
	db.exec('CREATE TABLE requests (id TEXT PRIMARY KEY, result TEXT)');
	db.prepare('INSERT INTO requests VALUES (?, NULL)').run(REQUEST);
	db.prepare('INSERT INTO requests VALUES (?, ?)').run(
		'passed-request',
		JSON.stringify({ status: 'passed' })
	);
	db.close();
	const base = { queue_host: 'daniel-primary-mbp', queue_home: home };
	expect(inspectSharedQueue('daniel-primary-mbp', { ...base, request_id: REQUEST })).toBe(
		'pending'
	);
	expect(inspectSharedQueue('daniel-primary-mbp', { ...base, request_id: 'passed-request' })).toBe(
		'passed'
	);
	expect(inspectSharedQueue('daniel-primary-mbp', { ...base, request_id: 'missing-id' })).toBe(
		'missing'
	);
	expect(inspectSharedQueue('other-host', { ...base, request_id: REQUEST })).toBe('pending');

	const rollup = (conclusion?: string, status = 'COMPLETED') =>
		JSON.stringify({
			state: 'OPEN',
			headRefOid: HEAD.toUpperCase(),
			url: 'https://github.com/dafuga/harness/pull/2354',
			statusCheckRollup: [
				{ status, conclusion },
				{ status: 'COMPLETED', conclusion: 'SKIPPED' }
			]
		});
	expect(parseDetachedGitHubChecks(rollup('SUCCESS'))).toMatchObject({
		state: 'passed',
		head: HEAD
	});
	expect(parseDetachedGitHubChecks(rollup('FAILURE'))).toMatchObject({ state: 'failed' });
	expect(parseDetachedGitHubChecks(rollup(undefined, 'IN_PROGRESS'))).toMatchObject({
		state: 'pending'
	});
	expect(
		parseDetachedGitHubChecks(JSON.stringify({ state: 'MERGED', headRefOid: HEAD }))
	).toMatchObject({
		state: 'passed'
	});
});
