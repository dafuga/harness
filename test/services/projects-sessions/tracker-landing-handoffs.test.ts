import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { detachedWorld, hour, portReturning } from '../../support/trackerDetachedCheckFixture';
import { sweepDetachedChecks } from '../../../src/services/projects-sessions/tracker-supervisor-service/detachedCheckRecheck';
import { releaseTrackerDependencies } from '../../../src/services/projects-sessions/tracker-supervisor-service/releaseTrackerDependencies';
import { sweepDependencyWaits } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { acknowledgeCosReceipt } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosAcknowledged';
import { cosReceiptReference } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';

const train = 'gwepkjxa16';
const tool = 'gnma04ehkj';
const heads = new Map([
	[3297, 'abd652cdd6bd68f5d2338adf97ec1f0e2d569ec3'],
	[3315, '7ecd55fe30ff5f00537ac4323da7cb3e6b0bdfa5'],
	[3316, '51219ce7da877437d5622d2c23f1c2c74e18adce']
]);
const first = 'waiting on Chief of Staff review and landing of PR #3297';
const batch =
	'waiting on Chief of Staff landing of Batch A (#3297), Batch B (#3315), and Batch C (#3316)';

function replay() {
	const w = detachedWorld();
	w.seed(train);
	w.seed(tool);
	const write = (fields: Record<string, unknown>) => w.store.appendLocal({ itemId: train, fields });
	write({
		title: 'Hub finish: merge train (all ready changes to main, fast)',
		computer: 'dcnuc3',
		schedule_never: 1,
		status: 'blocked',
		blocked_reason: first
	});
	write({
		'note+':
			'PR #3297 (land/hub @ abd652cdd6) open with GitHub CI running; tracker land on dcnuc3 blocked on gnma04 (#3293).'
	});
	w.stall(train, first, '882');
	const port = portReturning(async () => ({ shared: 'pending' }));
	let state: 'pending' | 'passed' = 'pending';
	let review = 'REVIEW_REQUIRED';
	port.inspectPull = async ({ pr }) => ({ head: heads.get(Number(pr)), state, review });
	const tick = async () => {
		releaseTrackerDependencies(w.store);
		sweepDependencyWaits(w.store);
		await sweepDetachedChecks(w.store, port, { now: w.now });
		const alerts = w.alertsFor(train, 'landing-handoff');
		expect(alerts).toHaveLength(1);
		return alerts[0];
	};
	return {
		...w,
		write,
		port,
		tick,
		green: () => {
			state = 'passed';
		},
		approve: () => {
			review = 'APPROVED';
		}
	};
}

test('runs #882 and #888 share one landing handoff, escalate once and recheck tooling without releasing', async () => {
	const w = replay();
	const a = await w.tick();
	for (const field of [
		'#3297',
		heads.get(3297)!,
		'Chief of Staff',
		'pending',
		'dcnuc3',
		'gnma04',
		new Date(w.now() + hour / 2).toISOString()
	])
		expect(a.reason).toContain(field);
	w.advance(hour / 2);
	const late = await w.tick();
	expect(late.reason).toContain('overdue');
	w.advance(hour / 2);
	expect(await w.tick()).toEqual(late);
	w.write({ blocked_reason: batch });
	w.stall(train, batch, '888');
	const all = await w.tick();
	for (const head of heads.values()) expect(all.reason).toContain(head);
	expect(all.reason).not.toContain('#3293');
	expect(await w.childrenOf(train)).toEqual([]);
	expect(acknowledgeCosReceipt(w.store, cosReceiptReference(all), [all])).toBe(true);
	w.advance(hour);
	expect(await w.tick()).toEqual(all);
	w.store.appendLocal({ itemId: tool, fields: { status: 'done' } });
	const cleared = await w.tick();
	expect(cleared.reason).toContain('gnma04ehkj done');
	expect(await w.tick()).toEqual(cleared);
	w.green();
	expect((await w.tick()).reason).toContain('passed');
	w.approve();
	expect((await w.tick()).reason).toContain('APPROVED');
	expect(await w.get(train)).toMatchObject({
		status: 'blocked',
		schedule_hold: { reason: 'Never auto-launch', until: null },
		auto: null
	});
});

test('a completed structured tooling wait never authorizes release, even without a schedule hold', async () => {
	const w = replay();
	w.write({ blocked_on: tool, schedule_never: 0 });
	w.store.appendLocal({ itemId: tool, fields: { status: 'done' } });
	const pending = await w.tick();
	w.write({ 'note+': 'Review approved: PR #3297 at ' + heads.get(3315) + ' by Chief of Staff' });
	expect(await w.tick()).toEqual(pending);
	w.write({ 'note+': 'Review approved: PR #3297 at ' + heads.get(3297) + ' by Chief of Staff' });
	expect((await w.tick()).reason).toContain('Tracker review approved');
	expect(await w.get(train)).toMatchObject({ status: 'blocked', auto: null });
});

test('failed inspection never pins a short hash and an in-flight unblock retires the alert', async () => {
	const w = replay();
	w.port.inspectPull = async () => {
		throw new Error('offline');
	};
	const alert = await w.tick();
	expect(alert.reason).toContain('verify exact head');
	expect(alert.reason).not.toContain('abd652cdd6');
	w.port.inspectPull = async () => {
		w.write({ status: 'done' });
		return { state: 'passed', head: heads.get(3297) };
	};
	await sweepDetachedChecks(w.store, w.port, { now: w.now });
	expect(w.alertsFor(train, 'landing-handoff')).toEqual([alert]);
	await sweepDetachedChecks(w.store, w.port, { now: w.now });
	expect(w.alertsFor(train, 'landing-handoff')).toEqual([]);
});
