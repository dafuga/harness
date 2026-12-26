import { DatabaseSync } from 'node:sqlite';
import { onTestFinished, test } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { composeTrackerWatches } from '../../../src/services/projects-sessions/tracker-native-runtime-service/composeTrackerWatches';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { fixturePolicy, primary } from '../../support/trackerDispatcherFixture';
import { TrackerNativeRuntimeService } from '../../../src/services/projects-sessions/TrackerNativeRuntimeService';
import { readWatchdogAlerts } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostWatchdogState';
import { sweepDependencyWaits } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerDependencyWaits';
import { releaseTrackerDependencies } from '../../../src/services/projects-sessions/tracker-supervisor-service/releaseTrackerDependencies';

const task = 'consumer01';
const source = 'source01';
const reason = 'waiting for current prototype export and factory bindings';
const receipt = { note: 'artifact receipt: verified export bundle v2 and bindings' };

function replay() {
	const db = new DatabaseSync(':memory:');
	onTestFinished(() => db.close());
	let now = Date.UTC(2026, 11, 20);
	const { items, store } = new TrackerNativeRuntimeService(db, {
		node: primary,
		role: 'hub',
		now: () => now,
		manualLaunch: true,
		planLaunch: (fields, current) => ({
			...fields,
			auto: current?.auto ?? true,
			launch_target: primary
		})
	});
	const repo = new TrackerDispatchRepository(store);
	for (const id of [task, source])
		store.appendLocal({ itemId: id, fields: { title: id, kind: 'task', project: 'harness' } });
	const act = async (verb: string, body = {}, expected = 200) => {
		const response = await items.handle(
			new Request(new URL('/items/' + task + (verb && '/' + verb), 'file:///'), {
				method: verb ? 'POST' : 'PATCH',
				body: JSON.stringify(body)
			})
		);
		expect(response.status, verb || 'update').toBe(expected);
	};
	const wait = { on: source, owner: 'reviewer', recheck: new Date(now + 10 * 60000).toISOString() };
	const row = () => db.prepare('SELECT * FROM items WHERE id = ?').get(task);
	const advance = () => {
		now += 9 * 60000;
	};
	return { store, repo, act, wait, row, advance };
}

test('a plain missing export stays blocked through retry and upstream completion until confirmed', async () => {
	const { store, repo, act, wait, row, advance } = replay();
	await act('block', { reason });
	store.database
		.prepare(
			"INSERT INTO runs(item_id, rung, cli, model, state, outcome, queued_at, started_at, ended_at) VALUES (?, 'test', 'test', 'test', 'finished', 'blocked', ?, ?, ?)"
		)
		.run(task, store.now(), store.now(), store.now());
	advance();
	await act('launch', { force: true }, 409);
	await act('progress', { text: 'retry' }, 409);
	await act('start', {}, 409);
	await act('reopen', {}, 409);
	await act('', { status: 'open' }, 409);
	await act('unblock', receipt, 409);
	await act('block', wait);
	await act('unblock', receipt, 409);
	store.appendLocal({ itemId: source, fields: { status: 'done' } });
	releaseTrackerDependencies(store);
	expect(row()).toMatchObject({ status: 'blocked', blocked_on: source, auto: null });
	sweepDependencyWaits(store);
	expect(Object.values(readWatchdogAlerts(store)).some((a) => a.reason.includes('missed'))).toBe(
		false
	);
	await act('unblock', { note: 'ready' }, 409);
	await act('unblock', { note: 'override:  ' }, 409);
	advance();
	for (let i = 0; i < 2; i++) sweepDependencyWaits(store);
	const missed = Object.values(readWatchdogAlerts(store)).filter((a) =>
		a.reason.includes('missed')
	);
	expect(missed).toHaveLength(1);
	expect(missed[0].reason).toContain(wait.owner);
	await act('unblock', receipt);
	const notes = new TrackerItemReadRepository(store.database).getStored(task).notes_log;
	const confirmation = notes.find(({ text }) => text.startsWith('unblocked:'))?.text;
	for (const value of [source, wait.owner, wait.recheck, receipt.note])
		expect(confirmation).toContain(value);
	await act('unblock', receipt, 409);
	await act('launch');
	const token = row()?.auto;
	expect(token).toBeTruthy();
	await act('launch');
	releaseTrackerDependencies(store);
	expect(row()?.auto).toBe(token);
	const claim = () =>
		new TrackerDispatcherService(repo, fixturePolicy(store.now)).claim(task, String(token));
	const results = await Promise.all([claim(), claim()]);
	expect(results.map((result) => result.status).sort()).toEqual(['held', 'start']);
	expect(repo.managedRuns().filter((run) => run.state !== 'finished')).toHaveLength(1);
});

test('an override needs a complete handoff and cannot defeat scheduling or approval holds', async () => {
	const { store, act, wait, row } = replay();
	const override = { note: 'override: verified equivalent input from release archive' };
	await act('block', { reason: 'missing artifacts', on: source });
	await act('unblock', override, 409);
	await act('block', wait);
	const set = (fields: Record<string, number | string>) =>
		store.appendLocal({ itemId: task, fields });
	set({ schedule_never: '1' });
	await act('unblock', override, 409);
	set({ schedule_never: '0', needs_daniel: 1 });
	await act('unblock', override, 409);
	set({ needs_daniel: 0 });
	await act('unblock', override);
	expect(row()).toMatchObject({ status: 'in_progress', blocked_on: null, auto: null });
});

test('an active run or a pending upstream decision holds even an explicit override', async () => {
	const { store, act, wait } = replay();
	const override = { note: 'override: equivalent input verified' };
	await act('block', { ...wait, reason });
	store.database
		.prepare(
			"INSERT INTO runs(item_id, rung, cli, model, state, queued_at, started_at) VALUES (?, 'test', 'test', 'test', 'running', ?, ?)"
		)
		.run(task, store.now(), store.now());
	await act('unblock', override, 409);
	store.database
		.prepare("UPDATE runs SET state = 'finished', ended_at = ? WHERE item_id = ?")
		.run(store.now(), task);
	await act('block', { ...wait, approval: true });
	await act('unblock', override, 409);
	await act('block', wait, 409);
	await act('', { blocked_on: 'other01' }, 409);
});

test('answering a question is not an artifact receipt', async () => {
	const { store, act, repo, wait, advance } = replay();
	await act('block', { reason, ...wait });
	advance();
	store.appendLocal({
		itemId: task,
		fields: {
			answer: 'yes',
			answered_at: new Date(store.now()).toISOString(),
			resolved: 1,
			needs_daniel: 0
		}
	});
	expect(repo.readSnapshot(task).item?.answeredCurrentBlock).toBe(false);
	await act('launch', {}, 409);
});

test('a matching watch reply records evidence without clearing the artifact block', async () => {
	const { store, act, row } = replay();
	await act('block', { reason });
	const items = new TrackerItemReadRepository(store.database);
	const watches = composeTrackerWatches(store, items, store.now);
	const watch = watches.add({ itemId: task, channel: 'gmail', criteria: { threadId: 'thread' } });
	const result = watches.applyEvent(watch.id, {
		channel: 'gmail',
		threadId: 'thread',
		externalEventId: 'reply',
		sender: 'reviewer',
		body: 'ready',
		receivedAt: store.now() + 1
	});
	expect(result).toMatchObject({ matched: true, unblocked: false });
	expect(row()?.status).toBe('blocked');
});
