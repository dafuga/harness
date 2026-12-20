import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import {
	detachedCheckAlertKind,
	getDetachedCheck,
	parseDetachedCheckHandoff
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDetachedChecks';
import { sweepDetachedChecks } from '../../../src/services/projects-sessions/tracker-supervisor-service/detachedCheckRecheck';
import { detachedWorld, HEAD, portReturning } from '../../support/trackerDetachedCheckFixture';

// Incident regression (ad1317 / 2446mspkjm run 4991): the hand-written block reason
// below opened a premature retro on the live hub. Current source must parse it into
// one monitored handoff with no retro while pending.
const REQUEST = '5256143d-6248-4967-a963-0332083f6433';
const exactReason = `Waiting on shared check ${REQUEST} for PR #2469. Test, types and PR only. Live source gap reported to 2dc1pv.`;

async function blockExactPair(w: ReturnType<typeof detachedWorld>, id: string) {
	w.seed(id);
	w.store.appendLocal({ itemId: id, fields: { owner: 'Hub parity' } });
	await w.act(id, 'start');
	await w.act(id, 'block', { reason: exactReason });
	w.stall(id, exactReason);
}

test('exact PR-only block/exit pair creates one monitored handoff and no retro while pending', async () => {
	const w = detachedWorld();
	await blockExactPair(w, 'pronly01');
	expect(await w.childrenOf('pronly01')).toEqual([]);
	expect(w.alertsFor('pronly01', 'session-stall')).toEqual([]);
	expect(parseDetachedCheckHandoff(exactReason)).toEqual({ requestId: REQUEST, pr: 2469 });
	const outcomes = await sweepDetachedChecks(w.store, undefined, { now: w.now });
	expect(outcomes[0]).toMatchObject({ itemId: 'pronly01', action: 'waiting' });
	expect(getDetachedCheck(w.store.database, 'pronly01')).toMatchObject({
		request_id: REQUEST,
		pr: 2469,
		owner: 'Hub parity',
		state: 'waiting'
	});
	const pending = portReturning(async () => ({ shared: 'pending' }));
	expect((await sweepDetachedChecks(w.store, pending, { now: w.now }))[0]).toMatchObject({
		itemId: 'pronly01',
		action: 'waiting'
	});
	expect(w.alertsFor('pronly01', detachedCheckAlertKind)).toEqual([]);
	expect(await w.childrenOf('pronly01')).toEqual([]);
});

test('exact PR-only pair: terminal failure alerts once, stays blocked, and never retros', async () => {
	const w = detachedWorld();
	await blockExactPair(w, 'pronly02');
	const port = portReturning(async () => ({ shared: 'failed' }));
	expect((await sweepDetachedChecks(w.store, port, { now: w.now }))[0]).toMatchObject({
		itemId: 'pronly02',
		action: 'failed'
	});
	await sweepDetachedChecks(w.store, port, { now: w.now });
	w.stall('pronly02', exactReason);
	const alerts = w.alertsFor('pronly02', detachedCheckAlertKind);
	expect(alerts).toHaveLength(1);
	expect(alerts[0].reason).toContain('failed');
	expect(await w.get('pronly02')).toMatchObject({ status: 'blocked' });
	expect(await w.childrenOf('pronly02')).toEqual([]);
	expect(getDetachedCheck(w.store.database, 'pronly02')?.state).toBe('failed');
});

test('exact PR-only pair: pass wakes the verification owner once without granting merge', async () => {
	const w = detachedWorld();
	await blockExactPair(w, 'pronly03');
	const pending = portReturning(async () => ({ shared: 'pending' }));
	await sweepDetachedChecks(w.store, pending, { now: w.now });
	const port = portReturning(async () => ({
		shared: 'passed',
		github: {
			state: 'passed',
			head: HEAD,
			run: 'https://github.com/dafuga/harness/actions/runs/2469'
		}
	}));
	expect((await sweepDetachedChecks(w.store, port, { now: w.now }))[0]).toMatchObject({
		itemId: 'pronly03',
		action: 'ready'
	});
	const item = await w.get('pronly03');
	// PR-only scope: the wake resumes the owner for its own decision; it never lands.
	expect(item).toMatchObject({ status: 'in_progress' });
	expect(item.status).not.toBe('done');
	expect(item.notes_log.at(-1).text).toContain('Detached verification passed');
	expect(item.notes_log.at(-1).text).toContain('PR #2469');
	expect(await sweepDetachedChecks(w.store, port, { now: w.now })).toEqual([]);
	expect(await w.get('pronly03')).toMatchObject({ status: 'in_progress' });
	expect(await w.childrenOf('pronly03')).toEqual([]);
});
