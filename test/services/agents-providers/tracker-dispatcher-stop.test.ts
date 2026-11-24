import { test } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import {
	dispatcherFixture,
	recorded,
	runFixture,
	sampleId,
	sampleToken,
	started
} from '../../support/trackerDispatcherFixture';

const generation = (run: { id: number; revision: number }) => ({
	id: run.id,
	revision: run.revision
});

test('a stop records one exact generation and survives reconnect without a repeat', async () => {
	const fixture = dispatcherFixture();
	const { run } = await runFixture(fixture);
	const request = { type: 'stop-request', reason: 'Daniel asked' } as const;
	const first = recorded(await fixture.service.record(sampleId, generation(run), request));
	expect(first.run).toMatchObject({
		state: 'running',
		stop_reason: 'Daniel asked',
		stop_requested_at: expect.any(Number)
	});
	const restarted = new TrackerDispatcherService(fixture.store, fixture.policy);
	expect(await restarted.record(sampleId, generation(run), request)).toMatchObject({
		status: 'ignored'
	});
	expect(await restarted.record(sampleId, generation(first.run), request)).toMatchObject({
		status: 'ignored',
		reason: 'stop already requested for this attempt'
	});
	expect(fixture.runs()).toHaveLength(1);
});

test('a stop cannot target a stale generation or another run', async () => {
	const fixture = dispatcherFixture();
	const { run } = await runFixture(fixture);
	const stale = { id: run.id, revision: run.revision - 1 };
	expect(
		await fixture.service.record(sampleId, stale, { type: 'stop-request', reason: 'old view' })
	).toMatchObject({ status: 'ignored' });
	const other = { id: run.id + 1, revision: 0 };
	expect(
		await fixture.service.record(sampleId, other, { type: 'stop-request', reason: 'wrong run' })
	).toMatchObject({ status: 'ignored' });
	expect(fixture.runs()[0]).toMatchObject({ state: 'running' });
	expect(fixture.runs()[0].stop_requested_at).toBeUndefined();
});

test('a graceful exit finishes as stopped with its exit code and blocks auto-retry', async () => {
	const fixture = dispatcherFixture();
	const { run } = await runFixture(fixture);
	const requested = recorded(
		await fixture.service.record(sampleId, generation(run), {
			type: 'stop-request',
			reason: 'Daniel asked'
		})
	);
	const exited = recorded(
		await fixture.service.record(sampleId, generation(requested.run), {
			type: 'monitor',
			session: 'exited',
			exitCode: 0
		})
	);
	expect(exited.retry).toBeUndefined();
	expect(exited.run).toMatchObject({
		state: 'finished',
		outcome: 'stopped',
		exit_code: 0,
		failure_reason: 'stopped: Daniel asked'
	});
	expect(fixture.item()).toMatchObject({
		status: 'blocked',
		awaitingAnswer: true,
		blockedReason: 'stopped: Daniel asked; resume explicitly to continue'
	});
	expect(fixture.runs()).toHaveLength(1);
});

test('escalation needs a separate confirmation and a live session after it stays residual', async () => {
	const fixture = dispatcherFixture();
	const { run } = await runFixture(fixture);
	const requested = recorded(
		await fixture.service.record(sampleId, generation(run), {
			type: 'stop-request',
			reason: 'hung run'
		})
	);
	expect(
		await fixture.service.record(sampleId, generation(requested.run), {
			type: 'stop-escalate',
			confirmed: false
		})
	).toMatchObject({ status: 'held', reason: 'escalation needs a separate confirmation' });
	const escalated = recorded(
		await fixture.service.record(sampleId, generation(requested.run), {
			type: 'stop-escalate',
			confirmed: true
		})
	);
	expect(escalated.run.stop_escalated_at).toEqual(expect.any(Number));
	const residual = recorded(
		await fixture.service.record(sampleId, generation(escalated.run), {
			type: 'monitor',
			session: 'live'
		})
	);
	expect(residual.run).toMatchObject({ state: 'running', stop_residual: true });
	expect(
		await fixture.service.record(sampleId, generation(residual.run), {
			type: 'monitor',
			session: 'live'
		})
	).toMatchObject({ status: 'held', reason: 'residual session still live after escalation' });
	expect(fixture.runs()).toHaveLength(1);
});

test('a queued launch is withdrawn rather than stopped', async () => {
	const fixture = dispatcherFixture();
	const reservation = await fixture.service
		.request(sampleId, { source: 'manual', token: sampleToken })
		.then(() => fixture.service.claim(sampleId, sampleToken))
		.then(started);
	expect(
		await fixture.service.record(sampleId, generation(reservation.run), {
			type: 'stop-request',
			reason: 'too early'
		})
	).toMatchObject({
		status: 'held',
		reason: 'attempt has not started; withdraw the queued launch instead'
	});
});

test('an explicit resume queues one new attempt for the same launch and then starts it', async () => {
	const fixture = dispatcherFixture();
	const { run } = await runFixture(fixture);
	const requested = recorded(
		await fixture.service.record(sampleId, generation(run), {
			type: 'stop-request',
			reason: 'Daniel asked'
		})
	);
	const stopped = recorded(
		await fixture.service.record(sampleId, generation(requested.run), {
			type: 'monitor',
			session: 'exited',
			exitCode: 0
		})
	);
	const resumed = recorded(
		await fixture.service.record(sampleId, generation(stopped.run), { type: 'stop-resume' })
	);
	expect(resumed.retry).toMatchObject({
		state: 'queued',
		attempt: 2,
		escalated_from: run.id,
		auto_token: sampleToken
	});
	expect(fixture.item()).toMatchObject({ status: 'in_progress', awaitingAnswer: false });
	expect(
		await fixture.service.record(sampleId, generation(stopped.run), { type: 'stop-resume' })
	).toMatchObject({ status: 'conflict', reason: 'a later attempt already exists for this launch' });
	const retry = resumed.retry!;
	expect(await fixture.service.prepare(sampleId, generation(retry))).toMatchObject({
		status: 'start',
		run: { id: retry.id, attempt: 2 }
	});
	expect(fixture.runs()).toHaveLength(2);
});

test('resume is refused for a run that was not stopped', async () => {
	const fixture = dispatcherFixture();
	const { run } = await runFixture(fixture);
	expect(
		await fixture.service.record(sampleId, generation(run), { type: 'stop-resume' })
	).toMatchObject({ status: 'ignored', reason: 'attempt was not stopped' });
});

test('the graceful interrupt is recorded once per exact generation', async () => {
	const fixture = dispatcherFixture();
	const { run } = await runFixture(fixture);
	const requested = recorded(
		await fixture.service.record(sampleId, generation(run), {
			type: 'stop-request',
			reason: 'Daniel asked'
		})
	);
	const signalled = recorded(
		await fixture.service.record(sampleId, generation(requested.run), { type: 'stop-signalled' })
	);
	expect(signalled.run).toMatchObject({ state: 'running', stop_signalled_at: expect.any(Number) });
	expect(
		await fixture.service.record(sampleId, generation(signalled.run), { type: 'stop-signalled' })
	).toMatchObject({ status: 'ignored', reason: 'interrupt already sent for this attempt' });
	expect(
		await fixture.service.record(sampleId, generation(run), { type: 'stop-signalled' })
	).toMatchObject({ status: 'ignored' });
});

test('an interrupt without a pending stop request is ignored', async () => {
	const fixture = dispatcherFixture();
	const { run } = await runFixture(fixture);
	expect(
		await fixture.service.record(sampleId, generation(run), { type: 'stop-signalled' })
	).toMatchObject({
		status: 'ignored',
		reason: 'no stop request is pending for this attempt'
	});
});
