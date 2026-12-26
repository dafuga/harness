import { expect, test, vi } from 'vitest';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import {
	acknowledgeCosReceipt,
	trackerAlertDisposition
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosAcknowledged';
import { trackerCosRound } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerCosRound';
import {
	cosReceiptReference,
	recordCosReceipts
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostCos';
import { overdueRecheckMs } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogAlerts';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { flagRecovery } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerRecoveryFlag';
import {
	emptyRecoveryState,
	recoveryHold,
	recoveryRung
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerRecoveryHistory';
import { configuredLaunchRuntime, fixtureNow } from '../../support/trackerLaunchConfigFixture';
import { quotaNode } from '../../support/trackerQuotaPauseFixture';
import { create, latestRun, launch, prefer, withHost } from '../../support/trackerTaskTypeHost';
import { withTempDir } from '../../support/temporary';

const minute = 60_000;

test.each(['failed', 'timed_out', 'abandoned'] as const)(
	'a watchdog retry of a %s run takes the current routing, not that model',
	(outcome) =>
		withHost(async (host) => {
			await host.api('POST', '/autolaunch/prefer', prefer);
			const id = await create(host, 'Add the synthetic export view');
			await launch(host, id);
			const runs = new TrackerRunReadRepository(host.database, quotaNode);
			const items = new TrackerItemReadRepository(host.database, () => host.clock.now);
			const old = {
				...runs.list({ itemId: id })[0],
				state: 'finished' as const,
				outcome,
				failure_reason: 'synthetic failure',
				model: 'claude-fable-5-2',
				rung: 'fable'
			};
			const rung = recoveryRung(old, items.getStored(id), quotaNode)!;
			host.database.prepare("UPDATE runs SET state = 'finished', outcome = ?").run(outcome);
			host.endSessions();
			const fields = { status: 'in_progress', auto: null };
			host.runtime.store.appendLocal({ itemId: id, fields });
			const result = await host.runtime.dispatch!.request(id, {
				source: 'recovery',
				token: 'relaunch-token',
				expectedAuto: null,
				rung
			});
			expect(result).toMatchObject({ status: 'requested' });
			expect(latestRun(host, id).id).toBeGreaterThan(old.id);
			expect(latestRun(host, id).model).toBe('claude-sonnet-5-5');
		})
);

test('a watchdog retry of a clean Ember exit takes the current routing, not that model', () =>
	withHost(async (host) => {
		await host.api('POST', '/autolaunch/prefer', prefer);
		const id = await create(host, 'Add the synthetic export view');
		await launch(host, id);
		const runs = new TrackerRunReadRepository(host.database, quotaNode);
		const items = new TrackerItemReadRepository(host.database, () => host.clock.now);
		const old = {
			...runs.list({ itemId: id })[0],
			state: 'finished' as const,
			outcome: 'failed' as const,
			failure_reason: 'synthetic clean exit',
			cli: 'muse',
			rung: 'ember',
			model: 'muse-ember-1.1',
			effort: 'max'
		};
		const rung = recoveryRung(old, items.getStored(id), quotaNode)!;
		expect(rung).toMatchObject({
			cli: 'muse',
			model: 'muse-ember-1.1',
			effort: 'max',
			reroute: true
		});
		expect(rung).not.toHaveProperty('climbFrom');
		host.database.prepare("UPDATE runs SET state = 'finished', outcome = 'failed'").run();
		host.endSessions();
		host.runtime.store.appendLocal({
			itemId: id,
			fields: { status: 'in_progress', auto: null }
		});
		const result = await host.runtime.dispatch!.request(id, {
			source: 'recovery',
			token: 'relaunch-token',
			expectedAuto: null,
			rung
		});
		expect(result).toMatchObject({ status: 'requested' });
		expect(latestRun(host, id).id).toBeGreaterThan(old.id);
		expect(latestRun(host, id)).toMatchObject({ cli: 'claude', model: 'claude-sonnet-5-5' });
	}));

test('replay #5301: provider-aware recovery accepts Muse and Gemini, rejects unknown, preserves holds', () =>
	withHost(async (host) => {
		await host.api('POST', '/autolaunch/prefer', prefer);
		const id = await create(host, 'Replay #5301 recovery');
		await launch(host, id);
		const item = new TrackerItemReadRepository(host.database, () => host.clock.now).getStored(id);
		const base = new TrackerRunReadRepository(host.database, quotaNode).list({ itemId: id })[0];
		const muse = {
			...base,
			id: 5301,
			cli: 'muse',
			rung: 'ember',
			model: 'muse-ember-1.1',
			effort: 'max',
			state: 'finished' as const,
			outcome: 'failed' as const,
			failure_reason: 'session exited 1'
		};
		const gemini = { ...base, cli: 'gemini', rung: 'gemini-4-neon', model: 'gemini-4-neon' };
		const agy = { ...base, cli: 'gemini', rung: 'sonnet', model: 'antigravity-claude-sonnet-5-5' };
		expect(recoveryRung(muse, item, quotaNode)).toMatchObject({ cli: 'muse', reroute: true });
		expect(recoveryRung(gemini, item, quotaNode)).toMatchObject({ cli: 'gemini', reroute: true });
		expect(recoveryRung(agy, item, quotaNode)).toMatchObject({
			cli: 'gemini',
			model: 'antigravity-claude-sonnet-5-5',
			reroute: true
		});
		expect(recoveryRung({ ...muse, model: 'unknown' }, item, quotaNode)).toBeUndefined();
		expect(recoveryRung({ ...muse, cli: 'other' }, item, quotaNode)).toBeUndefined();
		const handoffNote = 'stopped: watchdog context handoff; resume from: branch fix/8z3n76';
		const notes_log = [
			{ at: new Date(host.clock.now + 1000).toISOString(), node: quotaNode, text: handoffNote }
		];
		const handoff = recoveryRung(muse, { ...item, notes_log }, quotaNode);
		expect(handoff).toMatchObject({ cli: 'muse', model: 'muse-ember-1.1' });
		expect(handoff?.reroute).toBeUndefined();
		const blocked = { ...muse, outcome: 'blocked' as const, ended_at: host.clock.now + 5000 };
		expect(
			recoveryHold(item, blocked, { changedAt: host.clock.now, now: host.clock.now + 6000 })
		).toBeTruthy();
	}));

test('related-run overlap without force holds recovery launch when a child run is live', () =>
	withHost(async (host) => {
		const parent = await create(host, 'Parent item for overlap check');
		const child = await create(host, 'Retro: Parent item for overlap check', { parent });
		await launch(host, child);
		host.runtime.store.appendLocal({
			itemId: parent,
			fields: { status: 'in_progress', auto: null }
		});
		const result = await host.runtime.dispatch!.request(parent, {
			source: 'recovery',
			token: 'overlap-recovery-token',
			expectedAuto: null
		});
		expect(result).toMatchObject({ status: 'held' });
		expect('reason' in result && result.reason).toContain(child);
	}));

function seedBlockedRecovery(
	{ runtime, database }: ReturnType<typeof configuredLaunchRuntime>,
	id: string,
	now: number
) {
	const fields = { title: id, kind: 'task', status: 'in_progress', computer: quotaNode };
	runtime.store.appendLocal({ itemId: id, fields });
	const item = new TrackerItemReadRepository(database, () => now).getStored(id);
	const key = `tracker_session_recovery:${id}`;
	flagRecovery(runtime.store, { item, key, state: emptyRecoveryState }, now, 'no verified model');
	return Object.values(readWatchdogAlerts(runtime.store)).find(
		(a) => a.item_id === id && a.kind === 'recovery-failed'
	)!;
}

test('blocked recovery persists owner and timed recheck, checks ack separately from emission, escalates once', () =>
	withTempDir('hnt-recovery-fallback-', async (root) => {
		const env = configuredLaunchRuntime(root);
		const { database, runtime } = env;
		let now = fixtureNow;
		try {
			const [esc, ack, clr] = ['recov001', 'recov002', 'recov003'].map((id) =>
				seedBlockedRecovery(env, id, now)
			);
			recordCosReceipts(runtime.store, [esc, ack, clr]);
			expect(trackerAlertDisposition(runtime.store, now)(esc)).not.toBe('acknowledged');
			const saved = JSON.parse(runtime.store.getMeta('tracker_session_recovery:recov001') ?? '{}');
			expect(saved.fallback).toMatchObject({
				owner: 'Chief of Staff',
				recheckAt: now + overdueRecheckMs,
				state: 'active'
			});
			expect(acknowledgeCosReceipt(runtime.store, cosReceiptReference(ack), [ack])).toBe(true);
			runtime.store.appendLocal({
				itemId: 'recov003',
				fields: { status: 'open', blocked_reason: null }
			});
			const cos = trackerCosRound(
				runtime.store,
				{ scan: vi.fn(), send: vi.fn(async () => true) } as never,
				{
					now: () => now,
					local: () => Object.values(readWatchdogAlerts(runtime.store))
				}
			);
			now += overdueRecheckMs + minute;
			await cos.run(new AbortController().signal, true);
			await cos.run(new AbortController().signal, true);
			const missed = (id: string) =>
				Object.values(readWatchdogAlerts(runtime.store)).filter(
					(a) => a.item_id === id && a.identity.endsWith(':recheck-missed')
				);
			expect(missed('recov001')).toHaveLength(1);
			expect(missed('recov001')[0].reason).toContain('Owner: Chief of Staff.');
			expect([missed('recov002').length, missed('recov003').length]).toEqual([0, 0]);
		} finally {
			database.close();
		}
	}));
