import { afterEach, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { formatNativeTrackerInspection } from '../../../src/commands/projects-sessions/tracker-command/formatNativeTrackerInspection';
import type { NativeTrackerItemDetail } from '../../../src/commands/projects-sessions/tracker-command/nativeTrackerCli.types';
import { formatTrackerDigest } from '../../../src/repositories/projects-sessions/tracker-item-read-repository/formatTrackerDigest';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { trackerHostWatchdog } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdog';
import { expectedWait } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerExpectedWait';
import { hasOpenSession } from '../../../src/services/agents-providers/tracker-dispatcher-service/runIdentity';
import {
	buildTrackerManualPresence,
	manualPresenceTtlMs
} from '../../../src/utils/projects-sessions/trackerManualPresence';
import {
	handFixture,
	host,
	itemId,
	minute,
	seedFinishedRun,
	start
} from '../../support/trackerHandSessionLivenessFixture';

const open: ReturnType<typeof handFixture>[] = [];
const fixtureFor = (...input: Parameters<typeof handFixture>) => {
	const fixture = handFixture(...input);
	open.push(fixture);
	return fixture;
};
afterEach(() => open.splice(0).forEach(({ database }) => database.close()));

const iso = (minutes: number) => new Date(start + minutes * minute).toISOString();

async function postAction(
	fixture: ReturnType<typeof handFixture>,
	action: 'start' | 'note' | 'done',
	body: Record<string, unknown> = {}
) {
	const api = new TrackerLocalApiService(fixture.store, fixture.items, {
		runs: new TrackerRunReadRepository(fixture.database, host)
	});
	const res = await api.handle(
		new Request(`http://127.0.0.1:7700/items/${itemId}/${action}`, {
			method: 'POST',
			body: JSON.stringify(body)
		})
	);
	expect(res.status).toBe(200);
	return fixture.items.getStored(itemId);
}

test('fresh manual presence with zero managed runs blocks duplicate launch and is visible to watchdog and CoS', async () => {
	const fixture = fixtureFor({ status: 'open' });
	const started = await postAction(fixture, 'start');
	expect(started.manual_presence).toEqual({
		item_id: itemId,
		host,
		updated_at: new Date(start).toISOString(),
		expires_at: new Date(start + manualPresenceTtlMs).toISOString()
	});

	fixture.at(15);
	const refreshed = await postAction(fixture, 'note', {
		text: 'session heartbeat: running unit tests'
	});
	expect(refreshed.manual_presence).toMatchObject({
		item_id: itemId,
		host,
		summary: 'running unit tests',
		expires_at: iso(45)
	});

	fixture.at(40);
	await fixture.tick();
	expect(fixture.issues()).toEqual([]);
	expect(fixture.launch).not.toHaveBeenCalled();

	// Dispatcher also treats fresh manual presence as an open session.
	expect(
		hasOpenSession(
			{
				item: {
					id: itemId,
					title: 'task',
					kind: 'task',
					status: 'in_progress',
					manualPresence: refreshed.manual_presence
				},
				runs: [],
				nextRunId: 1
			},
			{ node: host } as never,
			fixture.now()
		)
	).toBe(true);
});

test('fresh manual presence is visible in tracker show, tracker digest, and watchdog dry-run', async () => {
	const fixture = fixtureFor({ status: 'open' });
	await postAction(fixture, 'start');
	fixture.at(15);
	const refreshed = await postAction(fixture, 'note', {
		text: 'session heartbeat: running unit tests'
	});
	fixture.at(40);

	const digest = fixture.items.digest(fixture.now());
	expect(digest.manual_sessions).toHaveLength(1);
	expect(digest.manual_sessions?.[0].manual_presence).toMatchObject({
		host,
		state: 'fresh',
		summary: 'running unit tests'
	});
	expect(formatTrackerDigest(digest)).toContain(`MANUAL SESSIONS (1; for Chief of Staff)`);
	expect(formatTrackerDigest(digest)).toContain(`fresh on ${host}`);

	const shown = formatNativeTrackerInspection(
		'show',
		refreshed as unknown as NativeTrackerItemDetail
	);
	expect(shown).toContain(`manual session:`);
	expect(shown).toContain(`on ${host}`);
	expect(shown).toContain('running unit tests');

	const watchdog = trackerHostWatchdog(
		fixture.store,
		{ tmux: '/usr/bin/tmux', scan: async () => [] } as never,
		{ now: () => fixture.now() }
	);
	const dryRun = await watchdog.inspect(itemId, new AbortController().signal);
	expect(dryRun.recovery).toEqual([]);
	expect(dryRun.manual_sessions).toEqual([
		expect.objectContaining({
			item_id: itemId,
			host,
			state: 'fresh',
			summary: 'running unit tests'
		})
	]);
});

test('expired manual presence alerts CoS without duplicate launch, and explicit stop clears presence for recovery', async () => {
	const fixture = fixtureFor({ status: 'open' });
	await postAction(fixture, 'start');

	// After TTL expiry without a live managed run, watchdog alerts CoS once naming host and expiry.
	fixture.at(45);
	await fixture.tick();
	expect(fixture.launch).not.toHaveBeenCalled();
	expect(fixture.status()).toBe('in_progress');
	expect(fixture.issues()).toContainEqual(
		expect.objectContaining({
			kind: 'manual-liveness-unknown',
			recover: false,
			reason: expect.stringContaining(`expired at ${iso(30)}`)
		})
	);
	expect(fixture.items.digest(fixture.now()).manual_sessions?.[0].manual_presence.state).toBe(
		'expired'
	);

	// Explicit stop clears manual_presence and allows recovery after grace.
	fixture.at(50);
	const stopped = await postAction(fixture, 'note', {
		text: 'stopped: manual Codex exited; resume from: feat/branch'
	});
	expect(stopped.manual_presence).toBeUndefined();
	fixture.at(65);
	await fixture.tick();
	expect(fixture.launch).toHaveBeenCalledOnce();
});

test('future-due eligibility hold across three polls keeps budget intact, never blocks, and suppresses stall retros', async () => {
	const fixture = fixtureFor({ due: iso(6000) });
	const launch = fixture.launch.mockResolvedValue({
		status: 'held',
		reason: 'item is not due'
	} as never);
	for (const minutes of [60, 62, 64]) {
		fixture.at(minutes);
		await fixture.tick();
	}
	expect(launch).not.toHaveBeenCalled();
	expect(fixture.status()).toBe('in_progress');
	const stored = JSON.parse(fixture.store.getMeta(`tracker_session_recovery:${itemId}`) ?? 'null');
	expect(stored?.failures ?? []).toEqual([]);
	expect(fixture.store.getMeta('watchdog_alerts')).toBeNull();
	expect(
		expectedWait(fixture.items.getStored(itemId), {
			kind: 'blocked',
			reason: 'item is not due',
			identity: 'hold:1'
		})
	).toBe(true);
});

test('preserves explicit auto-launch opt-out and approval holds with and without manual presence', async () => {
	const optedOut = fixtureFor({
		schedule_off: 1,
		schedule_hold_reason: 'Never auto-launch'
	});
	const presence = buildTrackerManualPresence({ itemId, host, now: start });
	optedOut.store.appendLocal({ itemId, fields: { manual_presence: JSON.stringify(presence) } });
	optedOut.at(10);
	await optedOut.tick();
	expect(optedOut.launch).not.toHaveBeenCalled();
	expect(optedOut.status()).toBe('in_progress');

	const approvedHold = fixtureFor({
		needs_daniel: 1,
		resolved: 0,
		question: 'Blocked: waiting on Daniel approval before merge'
	});
	approvedHold.at(60);
	expect(approvedHold.issues()).toContainEqual(
		expect.objectContaining({ recover: false, blockReason: expect.stringContaining('approval') })
	);
	await approvedHold.tick();
	expect(approvedHold.launch).not.toHaveBeenCalled();
	expect(approvedHold.status()).toBe('blocked');
});

test('genuine managed-run failure recovers normally without fresh manual presence', async () => {
	const fixture = fixtureFor({ due: iso(6000) });
	seedFinishedRun(fixture, { begun: start, ended: start + 5 * minute });
	fixture.at(20);
	await fixture.tick();
	expect(fixture.launch).toHaveBeenCalledOnce();
	expect(fixture.status()).toBe('in_progress');
});
