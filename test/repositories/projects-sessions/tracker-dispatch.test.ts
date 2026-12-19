import { DatabaseSync } from 'node:sqlite';
import { TrackerDispatchSchedulerService } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import { onTestFinished, test, vi } from 'vitest';
import { expect } from '../../verificationExpect';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerRunReceipt } from '../../../src/services/agents-providers/TrackerDispatcherService.types';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerHostModelPolicy } from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostModelPick';
import {
	fixturePolicy,
	liveEvidence,
	primary,
	recorded,
	sampleId,
	sampleToken,
	started
} from '../../support/trackerDispatcherFixture';
import { measureWorkload } from '../../support/measureWorkload';

test('commits one local claim and atomically rolls back an item transition with its run', async () => {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const now = () => 1780000000000;
	const policy = fixturePolicy(now);
	const store = new TrackerPersistenceService(database, primary, { now });
	const repo = new TrackerDispatchRepository(store);
	const dispatcher = new TrackerDispatcherService(repo, policy);
	const second = new TrackerDispatcherService(new TrackerDispatchRepository(store), policy);
	store.appendLocal({
		itemId: sampleId,
		fields: { title: 'Fixture', kind: 'task', status: 'open' }
	});
	expect(
		await dispatcher.request(sampleId, { source: 'manual', token: sampleToken })
	).toMatchObject({ status: 'requested' });
	expect(
		database.prepare('SELECT auto, launch_target FROM items WHERE id = ?').get(sampleId)
	).toEqual({ auto: sampleToken, launch_target: primary });

	const decisions = await Promise.all([
		dispatcher.claim(sampleId, sampleToken),
		second.claim(sampleId, sampleToken)
	]);
	expect(decisions.map(({ status }) => status).sort()).toEqual(['held', 'start']);
	const [run] = repo.managedRuns();
	expect(run).toMatchObject({ id: 1, revision: 1, state: 'queued', dispatch_at: now() });
	const reads = new TrackerRunReadRepository(database, primary);
	expect(reads.list()).toMatchObject([
		{ id: 1, item_id: sampleId, auto_token: sampleToken, state: 'queued' }
	]);
	expect(() => repo.assertLegacyRollbackSafe()).toThrow(
		'Tracker rollback blocked by run 1 (queued)'
	);

	await expectAtomicRollback(database, store, repo, run);
	database.exec("UPDATE runs SET state = 'running', session_id = 'legacy-session' WHERE id = 1");
	expect(repo.managedRuns()).toEqual([]);
	expect(reads.list()).toMatchObject([{ id: 1, state: 'running', session_id: 'legacy-session' }]);
	expect(() => repo.assertLegacyRollbackSafe()).toThrow(
		'Tracker rollback blocked by run 1 (running)'
	);
	database.exec("UPDATE runs SET state = 'verifying' WHERE id = 1");
	expect(() => repo.assertLegacyRollbackSafe()).toThrow(
		'Tracker rollback blocked by run 1 (verifying)'
	);
	database.exec("UPDATE runs SET state = 'finished', outcome = 'done' WHERE id = 1");
	expect(() => repo.assertLegacyRollbackSafe()).not.toThrow();

	await measureWorkload('service.agents-providers-tracker-dispatcher', 'retry-completion', () =>
		expectRetryCompletion(database, store, repo)
	);
});

async function expectAtomicRollback(
	database: DatabaseSync,
	store: TrackerPersistenceService,
	repo: TrackerDispatchRepository,
	run: TrackerRunReceipt
) {
	const seq = store.maxSeq();
	database.exec(
		"CREATE TRIGGER reject_item_update BEFORE UPDATE ON items BEGIN SELECT RAISE(ABORT, 'fixture write failed'); END"
	);
	await expect(
		repo.update(sampleId, () => ({
			result: { status: 'ignored', reason: 'fixture' },
			writes: { item: { status: 'blocked' }, runs: [{ ...run, revision: 2, state: 'finished' }] }
		}))
	).rejects.toThrow('fixture write failed');
	expect(store.maxSeq()).toBe(seq);
	expect(repo.managedRuns()).toEqual([run]);
}

async function expectRetryCompletion(
	database: DatabaseSync,
	store: TrackerPersistenceService,
	repo: TrackerDispatchRepository
) {
	database.exec('DROP TRIGGER reject_item_update');
	const itemId = 'retry-fixture';
	const token = 'first-native-request';
	const now = () => Date.parse('2026-11-27T21:01Z');
	const config = {} as Parameters<typeof trackerHostModelPolicy>[1];
	const policy = fixturePolicy(now, trackerHostModelPolicy(store, config, { now }));
	const dispatcher = new TrackerDispatcherService(repo, policy);
	store.appendLocal({
		itemId,
		fields: { title: 'Retry fixture', kind: 'task', status: 'open', model: 'gpt-6.2-astra:high' }
	});
	await dispatcher.request(itemId, { source: 'manual', token });
	const initial = started(await dispatcher.claim(itemId, token));
	expect(initial.selection).toMatchObject({ model: 'gpt-6.2-astra', intelligence: 'high' });
	const first = recorded(
		await dispatcher.record(itemId, initial.run, {
			type: 'session',
			session: liveEvidence(initial)
		})
	).run;
	database
		.prepare(
			`INSERT INTO runs (item_id, auto_token, rung, cli, model, state, outcome, queued_at)
			VALUES (?, 'retained-request', 'haiku', 'claude', 'claude-haiku-5-5', 'finished', 'failed', ?)`
		)
		.run(itemId, first.queued_at - 1);
	store.appendLocal({ itemId, fields: { model: 'gpt-6.2-sol:medium' } });
	const failed = recorded(
		await dispatcher.record(itemId, first, { type: 'monitor', session: 'exited', exitCode: 0 })
	);
	expect(failed.run).toMatchObject({ state: 'finished', outcome: 'failed' });
	expect(failed.retry).toMatchObject({ model: 'gpt-6.2-sol', effort: 'medium', pinned: true });
	store.appendLocal({ itemId, fields: { model: 'gpt-6.2-sol:low' } });
	const next = started(await dispatcher.prepare(itemId, failed.retry!));
	expect(next.selection).toMatchObject({ model: 'gpt-6.2-sol', intelligence: 'low' });
	const retry = recorded(
		await dispatcher.record(itemId, next.run, { type: 'session', session: liveEvidence(next) })
	).run;
	store.appendLocal({ itemId, fields: { status: 'done' } });
	const completed = await dispatcher.record(itemId, retry, { type: 'monitor', session: 'exited' });
	expect(recorded(completed).run).toMatchObject({ state: 'finished', outcome: 'done' });
	expect(repo.readSnapshot(itemId).runs).toMatchObject([
		{ id: first.id, revision: failed.run.revision + 1, outcome: 'failed', redone_by: retry.rung },
		{ revision: -1, outcome: 'failed', redone_by: null },
		{ id: retry.id, outcome: 'done' }
	]);
	expect(repo.managedRuns()).toEqual([]);
}

test('dispatch skips historical blocked receipts but retains history and current answers', async () => {
	const database = new DatabaseSync(':memory:');
	onTestFinished(() => database.close());
	const now = () => 1780000000000;
	const store = new TrackerPersistenceService(database, primary, { now });
	const repo = new TrackerDispatchRepository(store);
	const dispatcher = new TrackerDispatcherService(repo, fixturePolicy(now));
	const itemId = sampleId;
	store.appendLocal({ itemId, fields: { title: 'Fixture', kind: 'task', status: 'open' } });
	await dispatcher.request(itemId, { source: 'manual', token: sampleToken });
	const initial = started(await dispatcher.claim(itemId, sampleToken));
	const run = recorded(
		await dispatcher.record(itemId, initial.run, {
			type: 'session',
			session: liveEvidence(initial)
		})
	).run;
	store.appendLocal({
		itemId,
		fields: { status: 'blocked', blocked_reason: 'question', needs_daniel: 1, resolved: 0 }
	});
	const blocked = recorded(
		await dispatcher.record(itemId, run, { type: 'monitor', session: 'live' })
	).run;
	expect(blocked.outcome).toBe('blocked');
	expect(repo.managedRuns()).toEqual([]);
	const observe = vi.fn(async () => undefined);
	const scheduler = new TrackerDispatchSchedulerService(repo, dispatcher, {
		policy: fixturePolicy(now),
		runner: {
			observe,
			start: async () => undefined,
			refresh: async () => {
				database.exec(
					"UPDATE items SET resolved=1, needs_daniel=0, answered_at='2026-12-19T15:00:00Z'"
				);
			}
		}
	});
	// An answer that arrived during inventory has no evidence until the next poll.
	await scheduler.tick(new AbortController().signal);
	expect(observe).not.toHaveBeenCalled();
	await scheduler.tick(new AbortController().signal);
	expect(observe).toHaveBeenCalledOnce();
	expect(repo.managedRuns()).toMatchObject([{ id: run.id }]);
	for (const status of ['done', 'ignored', 'open']) {
		database.prepare('UPDATE items SET status=?').run(status);
		expect(repo.managedRuns()).toEqual([]);
	}
	database.exec("UPDATE items SET status='in_progress'");
	expect(repo.managedRuns()).toMatchObject([{ id: run.id }]);
	database.exec("UPDATE items SET auto='different-request'");
	expect(repo.managedRuns()).toEqual([]);
	expect(repo.readSnapshot(itemId).runs).toMatchObject([{ id: run.id, outcome: 'blocked' }]);
});
