import { expect } from 'vitest';
import { sweepDependencyWaits } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { readWatchdogAlerts } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { watchLaunchRequests } from '../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchLaunchRequests';
import { releaseTrackerDependencies } from '../../src/services/projects-sessions/tracker-supervisor-service/releaseTrackerDependencies';
import type { WaitWorld } from './trackerDependencyWaitsFixture';

const minute = 60_000;
const U1 = 'upstrm01';
const U2 = 'upstrm02';
const D1 = 'downstrm1';
const D3 = 'downstrm3';
const D4 = 'downstrm4';
const DUP = 'dupitem01';

export async function verifySupersededAndDuplicate(world: WaitWorld) {
	await world.blockOn(D4, U1);
	await world.blockOn(D4, U2);
	await world.act(U1, 'done', { note: 'promotion verified' });
	releaseTrackerDependencies(world.store);
	sweepDependencyWaits(world.store);
	expect(await world.get(D4)).toMatchObject({ status: 'blocked', blocked_on: U2 });
	expect(world.alertsFor(D4, 'blocker-done')).toEqual([]);
	const d1Released = await world.get(D1);
	expect(d1Released).toMatchObject({ status: 'in_progress' });
	expect(world.alertsFor(D1, 'blocker-done')).toHaveLength(1);
	releaseTrackerDependencies(world.store);
	sweepDependencyWaits(world.store);
	expect((await world.get(D1)).auto).toBe(d1Released.auto);
	await world.blockOn(DUP, U2);
	await world.act(DUP, 'done', { note: 'closed in favor of canonical' });
	world.stall(DUP, 'blocked', `waiting on ${U2}`, '4759');
	world.stall(DUP, 'failed', 'run ended failed', '4760');
	expect(await world.childrenOf(DUP)).toEqual([]);
	await world.act(U2, 'done', { note: 'promotion verified' });
	releaseTrackerDependencies(world.store);
	expect(await world.get(DUP)).toMatchObject({ status: 'done', auto: null });
	expect(world.alertsFor(DUP, 'blocker-done')).toEqual([]);
	expect(world.alertsFor(D3, 'blocker-done')).toHaveLength(1);
	expect(world.alertsFor(D4, 'blocker-done')).toHaveLength(1);
	expect(await world.get(D3)).toMatchObject({ status: 'in_progress' });
	expect(await world.get(D4)).toMatchObject({ status: 'in_progress' });
}

export async function verifyAgedLaunchAlert(world: WaitWorld) {
	world.store.appendLocal({
		itemId: 'ageditem1',
		fields: {
			title: 'Aged launch',
			kind: 'task',
			project: 'harness',
			computer: 'daniel-primary-mbp',
			status: 'open',
			priority: 'urgent',
			schedule_off: 1,
			schedule_hold_reason: 'Launch paused for the night'
		}
	});
	world.advance(16 * minute);
	watchLaunchRequests(world.store, world.now(), true);
	const aged = Object.values(readWatchdogAlerts(world.store)).filter(
		(alert) => alert.item_id === 'ageditem1'
	);
	expect(aged).toHaveLength(1);
	expect(aged[0].reason).toContain('Held: Launch paused for the night.');
	expect(aged[0].reason).not.toContain('next checkpoint');
}
