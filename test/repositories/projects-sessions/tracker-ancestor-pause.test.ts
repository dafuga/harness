import { test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerDispatchQueue } from '../../../src/services/projects-sessions/trackerDispatchQueue';
import { watchLaunchRequests } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerWatchLaunchRequests';
import { ancestorWorld, grandchild, parent, pause } from '../../support/trackerAncestorFixture';
import {
	dispatcherFixture,
	liveEvidence,
	sampleId,
	sampleToken,
	started
} from '../../support/trackerDispatcherFixture';

const skipNote = 'auto-launch skipped: ancestor parent is paused';

test('a queued automatic launch under a paused grandparent never starts and notes it once', async () => {
	const { dispatcher, repository, notes, queue, pauseParent, write } = ancestorWorld();
	queue('created');
	pauseParent();
	const held = { status: 'held', reason: 'ancestor parent is paused' };
	expect(await dispatcher.claim(grandchild, 'created')).toEqual(held);
	expect(await dispatcher.claim(grandchild, 'created')).toEqual(held);
	expect(repository.managedRuns()).toEqual([]);
	expect(notes()).toHaveLength(1);
	expect(notes()[0]).toContain(skipNote);

	write(parent, { status: 'open', blocked_reason: null });
	expect(await dispatcher.claim(grandchild, 'created')).toMatchObject({ status: 'start' });
});

test('due, idle-work and recovery requests skip descendants of a stopped ancestor', async () => {
	const { dispatcher, notes, write, now, repository } = ancestorWorld();
	const later = () => now() + 3_600_000;
	write(grandchild, { due: '2026-12-01' });
	const stops = [
		[{ status: 'blocked', blocked_reason: pause }, 'ancestor parent is paused'],
		[{ parked_until: '2027-01-01T00:00:00.000Z' }, 'ancestor parent is parked'],
		[{ schedule_never: '1' }, 'ancestor parent is set to never auto-launch']
	] as const;
	for (const [fields, reason] of stops) {
		write(parent, {
			status: 'open',
			blocked_reason: null,
			parked_until: null,
			schedule_never: '0'
		});
		write(parent, fields);
		const held = { status: 'held', reason };
		expect(await dispatcher.request(grandchild, { source: 'due', token: 'due' })).toEqual(held);
		expect(
			await dispatcher.request(grandchild, {
				source: 'automatic',
				token: 'idle',
				unchangedSince: later()
			})
		).toEqual(held);
		write(grandchild, { status: 'in_progress' });
		expect(
			await dispatcher.request(grandchild, {
				source: 'recovery',
				token: 'recover',
				expectedAuto: null
			})
		).toEqual(held);
		write(grandchild, { status: 'open' });
		expect(repository.readSnapshot(grandchild).item?.launch).toBeNull();
	}
	expect(notes()).toHaveLength(stops.length);
});

test('an unrelated block is not a pause, and an item that is not due earns no note', async () => {
	const { dispatcher, notes, write, pauseParent } = ancestorWorld();
	write(parent, { status: 'blocked', blocked_reason: 'waiting on the live Codex pause check' });
	write(grandchild, { due: '2026-12-01' });
	expect(await dispatcher.request(grandchild, { source: 'due', token: 'due' })).toMatchObject({
		status: 'requested'
	});
	write(grandchild, { due: null, auto: null, launch_source: null, launch_target: null });
	pauseParent();
	expect(await dispatcher.request(grandchild, { source: 'due', token: 'again' })).toEqual({
		status: 'held',
		reason: 'item is not due'
	});
	expect(notes()).toEqual([]);
});

test('only a manual launch made after the pause starts under a paused ancestor', async () => {
	const { dispatcher, repository, pauseParent, write } = ancestorWorld();
	await dispatcher.request(grandchild, { source: 'manual', token: 'before' });
	pauseParent();
	expect(await dispatcher.claim(grandchild, 'before')).toMatchObject({ status: 'held' });
	write(grandchild, { auto: null, launch_source: null, launch_target: null });
	await dispatcher.request(grandchild, { source: 'manual', token: 'after' });
	expect(await dispatcher.claim(grandchild, 'after')).toMatchObject({ status: 'start' });
	expect(repository.managedRuns()).toHaveLength(1);
});

test('a dropped session is recovered only when its launch followed the pause', async () => {
	const { dispatcher, repository, pauseParent, write } = ancestorWorld();
	const recover = (token: string, expectedAuto: string) =>
		dispatcher.request(grandchild, { source: 'recovery', token, expectedAuto });
	pauseParent();
	await dispatcher.request(grandchild, { source: 'manual', token: 'after' });
	const first = started(await dispatcher.claim(grandchild, 'after'));
	await dispatcher.record(grandchild, first.run, { type: 'startup-failed', reason: 'no tmux' });
	const [retry] = repository.managedRuns().filter(({ state }) => state === 'queued');
	const second = started(await dispatcher.prepare(grandchild, retry));
	await dispatcher.record(grandchild, second.run, {
		type: 'session',
		session: liveEvidence(second)
	});
	write(grandchild, { status: 'in_progress' });
	expect(await recover('same-pause', 'after')).not.toMatchObject({
		reason: 'ancestor parent is paused'
	});
	pauseParent();
	write(parent, { blocked_reason: 'Paused by Daniel again' });
	expect(await recover('new-pause', 'after')).toEqual({
		status: 'held',
		reason: 'ancestor parent is paused'
	});
});

test('the queue takes no fleet slot and raises no stuck alert for a skipped launch', async () => {
	const { database, store, repository, dispatcher, policy, notes, queue, pauseParent, now } =
		ancestorWorld();
	queue('created');
	pauseParent();
	const permitAutomatic = vi.fn(async () => true);
	const start = vi.fn();
	const lanes = new TrackerDispatchQueue(
		repository,
		dispatcher,
		{ policy, permitAutomatic, runner: { start } } as never,
		new Map()
	);
	const [candidate] = repository.candidates().filter(({ id }) => id === grandchild);
	expect(await lanes.claim(candidate, new AbortController().signal)).toBe(false);
	expect(permitAutomatic).not.toHaveBeenCalled();
	expect(start).not.toHaveBeenCalled();
	expect(notes()).toHaveLength(1);
	expect(watchLaunchRequests(store, now() + 86_400_000)).toBe(false);
	expect(database.prepare("SELECT v FROM meta WHERE k = 'watchdog_alerts'").all()).not.toEqual(
		expect.arrayContaining([expect.objectContaining({ v: expect.stringContaining(grandchild) })])
	);
});

test('a queued retry is retired when an ancestor is paused', async () => {
	const { dispatcher, repository, queue, pauseParent, notes } = ancestorWorld();
	queue('created');
	const first = started(await dispatcher.claim(grandchild, 'created'));
	await dispatcher.record(grandchild, first.run, { type: 'startup-failed', reason: 'no tmux' });
	const [retry] = repository.managedRuns().filter(({ state }) => state === 'queued');
	pauseParent();
	await dispatcher.prepare(grandchild, retry);
	expect(repository.managedRuns().filter(({ state }) => state !== 'finished')).toEqual([]);
	expect(repository.readSnapshot(grandchild).item?.launch).toBeNull();
	expect(notes()).toHaveLength(1);
});

test('an answered block under a paused ancestor is not reopened for a fresh launch', async () => {
	const { service, changeItem, writeRun, runs } = dispatcherFixture();
	await service.request(sampleId, { source: 'manual', token: sampleToken });
	const { run } = started(await service.claim(sampleId, sampleToken));
	writeRun({ ...run, state: 'finished', outcome: 'blocked', started_at: run.queued_at });
	const ancestorHold = { reason: 'ancestor parent is paused', sinceLaunch: true, noted: true };
	changeItem({ status: 'blocked', answeredCurrentBlock: true, ancestorHold });
	const reopen = () => service.record(sampleId, runs()[0], { type: 'answered-without-session' });
	expect(await reopen()).toMatchObject({ status: 'ignored' });
	changeItem({ ancestorHold: undefined });
	expect(await reopen()).toMatchObject({ status: 'recorded' });
});

test('an item blocked waiting on Daniel is never auto-launched', async () => {
	const { dispatcher, repository, write, queue } = ancestorWorld();
	queue('created');
	write(grandchild, { status: 'blocked', blocked_reason: 'waiting on Daniel: for later' });
	const held = { status: 'held', reason: 'item is blocked' };
	expect(await dispatcher.claim(grandchild, 'created')).toEqual(held);
	write(grandchild, { auto: null, launch_source: null, launch_target: null, due: '2026-12-01' });
	expect(await dispatcher.request(grandchild, { source: 'due', token: 'due' })).toEqual(held);
	expect(
		await dispatcher.request(grandchild, {
			source: 'automatic',
			token: 'idle',
			unchangedSince: Number.MAX_SAFE_INTEGER
		})
	).toEqual(held);
	expect(repository.managedRuns()).toEqual([]);
});
