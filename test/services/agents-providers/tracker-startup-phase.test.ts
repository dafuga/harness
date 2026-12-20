import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import {
	launchStartupGrace,
	launchStartupWarningAfter
} from '../../../src/services/agents-providers/tracker-dispatcher-service/runClaim';
import {
	dispatcherFixture,
	liveEvidence,
	recorded,
	reserveFixture,
	runFixture,
	sampleId
} from '../../support/trackerDispatcherFixture';

const progress = { type: 'startup-progress' } as const;

test('a launch that never acknowledges startup warns once before expiry and expires with its phase', async () => {
	const fixture = dispatcherFixture();
	const { service, runs, cosAlerts, advance } = fixture;
	const reservation = await reserveFixture(fixture);
	expect(reservation.run).toMatchObject({ startup_phase: 'dispatched', failure_reason: null });

	const awaiting = recorded(await service.record(sampleId, reservation.run, progress));
	expect(awaiting.run).toMatchObject({
		state: 'queued',
		startup_phase: 'awaiting-evidence',
		revision: reservation.run.revision + 1
	});
	// Repeated progress inside the window is a no-op: no revision churn, no warning.
	expect(await service.record(sampleId, awaiting.run, progress)).toMatchObject({
		status: 'recorded',
		run: { startup_phase: 'awaiting-evidence', revision: awaiting.run.revision }
	});
	expect(cosAlerts()).toEqual([]);

	advance(launchStartupWarningAfter);
	const stalled = recorded(await service.record(sampleId, awaiting.run, progress));
	expect(stalled.run).toMatchObject({ startup_phase: 'startup-stalled' });
	expect(cosAlerts()).toHaveLength(1);
	expect(cosAlerts()[0]).toMatchObject({
		kind: 'cos-message',
		key: `${sampleId}:startup-not-acknowledged:${stalled.run.id}`,
		host: stalled.run.node
	});
	expect(cosAlerts()[0]?.reason).toContain('has not acknowledged startup');
	expect(cosAlerts()[0]?.reason).toContain('Chief of Staff, check host startup');
	// A second progress record at the threshold does not warn again.
	expect(await service.record(sampleId, stalled.run, progress)).toMatchObject({
		status: 'recorded',
		run: { startup_phase: 'startup-stalled', revision: stalled.run.revision }
	});
	expect(cosAlerts()).toHaveLength(1);

	advance(launchStartupGrace - launchStartupWarningAfter);
	const expired = recorded(await service.record(sampleId, stalled.run, { type: 'never-started' }));
	expect(expired.run).toMatchObject({
		state: 'finished',
		outcome: 'abandoned',
		startup_phase: 'expired',
		started_at: null,
		failure_reason:
			'launch expired before startup: no host startup acknowledgment (phase: startup-stalled, waited 5m)'
	});
	expect(expired.retry).toMatchObject({ state: 'queued', attempt: 2, startup_phase: 'queued' });
	expect(runs()).toHaveLength(2);
});

test('expiry preserves a recorded startup failure cause with its phase', async () => {
	const fixture = dispatcherFixture();
	const { service, advance } = fixture;
	const reservation = await reserveFixture(fixture);
	const pending = recorded(
		await service.record(sampleId, reservation.run, {
			type: 'startup-failed',
			reason: 'spawn threw',
			pending: true
		})
	);
	expect(pending.run).toMatchObject({
		state: 'queued',
		failure_reason: 'spawn threw',
		startup_phase: 'startup-failed'
	});
	// The same pending cause again is a no-op.
	expect(
		await service.record(sampleId, pending.run, {
			type: 'startup-failed',
			reason: 'spawn threw',
			pending: true
		})
	).toMatchObject({ status: 'recorded', run: { revision: pending.run.revision } });

	advance(launchStartupGrace);
	const expired = recorded(await service.record(sampleId, pending.run, { type: 'never-started' }));
	expect(expired.run).toMatchObject({
		state: 'finished',
		outcome: 'abandoned',
		failure_reason: 'launch expired before startup: spawn threw (phase: startup-failed, waited 5m)'
	});
});

test('a delayed startup inside the grace adopts the session without warning or expiry', async () => {
	const fixture = dispatcherFixture();
	const { service, cosAlerts, advance } = fixture;
	const reservation = await reserveFixture(fixture);
	const awaiting = recorded(await service.record(sampleId, reservation.run, progress));
	advance(3 * 60_000);
	const stillWaiting = recorded(await service.record(sampleId, awaiting.run, progress));
	expect(stillWaiting.run).toMatchObject({ startup_phase: 'awaiting-evidence' });
	expect(cosAlerts()).toEqual([]);

	const session = { ...liveEvidence(reservation), startedAt: reservation.run.queued_at + 180_000 };
	const running = recorded(
		await service.record(sampleId, stillWaiting.run, { type: 'session', session })
	);
	expect(running.run).toMatchObject({
		state: 'running',
		startup_phase: 'started',
		failure_reason: null,
		started_at: session.startedAt
	});
	advance(launchStartupGrace);
	expect(await service.record(sampleId, running.run, { type: 'never-started' })).toMatchObject({
		status: 'ignored'
	});
	expect(cosAlerts()).toEqual([]);
});

test('progress on a running attempt is ignored', async () => {
	const fixture = dispatcherFixture();
	const { service, cosAlerts } = fixture;
	const { run } = await runFixture(fixture);
	expect(await service.record(sampleId, run, progress)).toEqual({
		status: 'ignored',
		reason: 'attempt is no longer an unstarted launch'
	});
	expect(cosAlerts()).toEqual([]);
});

test('operator cancellation before startup never warns and never retries', async () => {
	const fixture = dispatcherFixture();
	const { service, runs, cosAlerts, advance, changeItem } = fixture;
	const reservation = await reserveFixture(fixture);
	changeItem({ launch: null });
	advance(launchStartupGrace + 60_000);
	expect(await service.record(sampleId, reservation.run, progress)).toEqual({
		status: 'ignored',
		reason: 'launch cancelled or held before startup'
	});
	const cancelled = recorded(
		await service.record(sampleId, reservation.run, { type: 'never-started' })
	);
	expect(cancelled.run).toMatchObject({
		state: 'finished',
		outcome: 'abandoned',
		failure_reason: 'launch cancelled before startup',
		startup_phase: 'cancelled',
		started_at: null
	});
	expect(cancelled.retry).toBeUndefined();
	expect(runs()).toHaveLength(1);
	expect(cosAlerts()).toEqual([]);
});

test('an operator hold before startup never warns and queues no retry', async () => {
	const fixture = dispatcherFixture();
	const { service, runs, cosAlerts, advance, changeItem } = fixture;
	const reservation = await reserveFixture(fixture);
	changeItem({ scheduleOff: true, scheduleHoldReason: 'operator hold' });
	advance(launchStartupGrace + 60_000);
	expect(await service.record(sampleId, reservation.run, progress)).toEqual({
		status: 'ignored',
		reason: 'launch cancelled or held before startup'
	});
	const expired = await service.record(sampleId, reservation.run, { type: 'never-started' });
	expect(expired).toMatchObject({
		status: 'recorded',
		run: {
			state: 'finished',
			outcome: 'abandoned',
			failure_reason: expect.stringMatching(/^launch expired before startup/)
		}
	});
	if (expired.status === 'recorded') expect(expired.retry).toBeUndefined();
	expect(runs()).toHaveLength(1);
	expect(cosAlerts()).toEqual([]);
});
