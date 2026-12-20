import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import {
	detachedCheckAlertKind,
	getDetachedCheck
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDetachedChecks';
import { recordDetachedCheckHandoff } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDetachedCheckStore';
import { sweepDetachedChecks } from '../../../src/services/projects-sessions/tracker-supervisor-service/detachedCheckRecheck';
import {
	detachedWorld,
	HEAD,
	HEAD2,
	portReturning,
	REQUEST
} from '../../support/trackerDetachedCheckFixture';

function record(
	w: ReturnType<typeof detachedWorld>,
	itemId: string,
	extra: { verificationOnly?: boolean } = {}
) {
	return recordDetachedCheckHandoff(
		w.store,
		{
			itemId,
			owner: 'Chief of Staff',
			requestId: REQUEST,
			repo: 'dafuga/harness',
			pr: 2354,
			head: HEAD,
			...extra
		},
		w.now()
	);
}

test('a terminal pass wakes the merge owner once', async () => {
	const w = detachedWorld();
	w.seed('passed01');
	record(w, 'passed01');
	const port = portReturning(async () => ({
		shared: 'passed',
		github: {
			state: 'passed',
			head: HEAD,
			run: 'https://github.com/dafuga/harness/actions/runs/1'
		}
	}));
	const outcomes = await sweepDetachedChecks(w.store, port, { now: w.now });
	expect(outcomes[0]).toMatchObject({ itemId: 'passed01', action: 'ready' });
	const item = await w.get('passed01');
	expect(item).toMatchObject({ status: 'in_progress' });
	expect(item.auto).toBeTruthy();
	expect(item.notes_log.at(-1).text).toContain('Detached verification passed');
	const alerts = w.alertsFor('passed01', detachedCheckAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('ready');
	expect(await sweepDetachedChecks(w.store, port, { now: w.now })).toEqual([]);
	expect(await w.get('passed01')).toMatchObject({ auto: item.auto });
});

test('a passed head under an operator hold is held, then wakes when the hold clears', async () => {
	const w = detachedWorld();
	w.seed('held0001');
	record(w, 'held0001');
	w.store.appendLocal({ itemId: 'held0001', fields: { schedule_never: 1 } });
	const port = portReturning(async () => ({
		shared: 'passed',
		github: { state: 'passed', head: HEAD }
	}));
	const held = await sweepDetachedChecks(w.store, port, { now: w.now });
	expect(held[0]).toMatchObject({ action: 'held' });
	expect(held[0].reason).toContain('operator hold');
	expect(await w.get('held0001')).toMatchObject({ status: 'blocked' });
	await sweepDetachedChecks(w.store, port, { now: w.now });
	const heldNotes = (await w.get('held0001')).notes_log.filter(({ text }: { text: string }) =>
		text.includes('wakeup held')
	);
	expect(heldNotes).toHaveLength(1);
	w.store.appendLocal({ itemId: 'held0001', fields: { schedule_never: 0 } });
	const ready = await sweepDetachedChecks(w.store, port, { now: w.now });
	expect(ready[0]).toMatchObject({ action: 'ready' });
	expect(await w.get('held0001')).toMatchObject({ status: 'in_progress' });
});

test('a passed head with a live run is held and never relaunched', async () => {
	const w = detachedWorld();
	w.seed('livedet1');
	record(w, 'livedet1');
	w.store.database
		.prepare(
			`INSERT INTO runs(id, item_id, rung, cli, model, state, queued_at, started_at, auto_token)
			VALUES (9101, 'livedet1', 'ember', 'muse', 'muse-ember-1.1', 'running', ?, ?, 'live-token')`
		)
		.run(w.now(), w.now());
	const port = portReturning(async () => ({
		shared: 'passed',
		github: { state: 'passed', head: HEAD }
	}));
	const outcomes = await sweepDetachedChecks(w.store, port, { now: w.now });
	expect(outcomes[0]).toMatchObject({ action: 'held' });
	expect(outcomes[0].reason).toContain('live run #9101');
	expect(await w.get('livedet1')).toMatchObject({ status: 'blocked' });
});

test('a verification-only pass persists the result on the owner without merge authority', async () => {
	const w = detachedWorld();
	w.seed('veronly1');
	record(w, 'veronly1', { verificationOnly: true });
	expect(getDetachedCheck(w.store.database, 'veronly1')).toMatchObject({ verification_only: 1 });
	expect((await w.get('veronly1')).blocked_reason).toContain('no merge authority');
	const port = portReturning(async () => ({
		shared: 'passed',
		github: { state: 'passed', head: HEAD }
	}));
	const outcomes = await sweepDetachedChecks(w.store, port, { now: w.now });
	expect(outcomes[0]).toMatchObject({ itemId: 'veronly1', action: 'ready' });
	const item = await w.get('veronly1');
	expect(item).toMatchObject({ status: 'in_progress' });
	const note = item.notes_log.at(-1).text;
	expect(note).toContain('Detached verification passed');
	expect(note).toContain('verification-only result for Chief of Staff');
	expect(note).toContain('no merge authority');
	expect(note).not.toContain('resuming for Chief of Staff merge');
	const alerts = w.alertsFor('veronly1', detachedCheckAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('no merge authority');
	expect(alerts[0].reason).not.toContain('merge owner');
	await sweepDetachedChecks(w.store, port, { now: w.now });
	expect(w.alertsFor('veronly1', detachedCheckAlertKind)).toHaveLength(1);
});

test('operator launch pause holds a verification-only pass and keeps no-merge scope until it clears', async () => {
	const w = detachedWorld();
	w.seed('pausedv1');
	record(w, 'pausedv1', { verificationOnly: true });
	let paused = true;
	const port = portReturning(
		async () => ({ shared: 'passed', github: { state: 'passed', head: HEAD } }),
		{ isAutoLaunchPaused: () => paused }
	);
	const held = await sweepDetachedChecks(w.store, port, { now: w.now });
	expect(held[0]).toMatchObject({ action: 'held' });
	expect(held[0].reason).toContain('operator hold');
	expect(await w.get('pausedv1')).toMatchObject({ status: 'blocked' });
	const heldNote = (await w.get('pausedv1')).notes_log.at(-1).text;
	expect(heldNote).toContain('wakeup held');
	expect(heldNote).toContain('no merge authority');
	paused = false;
	const ready = await sweepDetachedChecks(w.store, port, { now: w.now });
	expect(ready[0]).toMatchObject({ action: 'ready' });
	const item = await w.get('pausedv1');
	expect(item).toMatchObject({ status: 'in_progress' });
	expect(item.notes_log.at(-1).text).toContain('no merge authority');
});

test('a superseded head alerts once and never resumes', async () => {
	const w = detachedWorld();
	const id = 'supersed1';
	w.seed(id);
	record(w, id);
	const port = portReturning(async () => ({
		shared: 'passed',
		github: { state: 'passed', head: HEAD2 }
	}));
	const outcomes = await sweepDetachedChecks(w.store, port, { now: w.now });
	expect(outcomes[0]).toMatchObject({ itemId: id, action: 'superseded' });
	await sweepDetachedChecks(w.store, port, { now: w.now });
	expect(w.alertsFor(id, detachedCheckAlertKind)).toHaveLength(1);
	expect(await w.get(id)).toMatchObject({ status: 'blocked' });
	expect(getDetachedCheck(w.store.database, id)?.state).toBe('superseded');
});
