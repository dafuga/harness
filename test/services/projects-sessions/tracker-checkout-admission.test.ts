import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { TrackerPersistenceService } from '../../../src/services/projects-sessions/TrackerPersistenceService';
import { TrackerLocalApiService } from '../../../src/services/projects-sessions/TrackerLocalApiService';
import { TrackerItemReadRepository } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerDispatchRepository } from '../../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { TrackerRunReadRepository } from '../../../src/repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerDispatcherService } from '../../../src/services/agents-providers/TrackerDispatcherService';
import { TrackerDispatchSchedulerService } from '../../../src/services/projects-sessions/TrackerDispatchSchedulerService';
import {
	trackerHostAdmission,
	trackerHostCheckoutHold
} from '../../../src/services/projects-sessions/tracker-native-runtime-service/trackerHostAdmission';
import { readTrackerItemDetail } from '../../../src/services/projects-sessions/tracker-local-api-service/readTrackerRunEndpoint';
import { normalizeTrackerCheckout } from '../../../src/utils/projects-sessions/trackerCheckout';
import { trackerItemInput } from '../../../src/utils/projects-sessions/trackerItemInput';
import type { TrackerItem } from '../../../src/repositories/projects-sessions/TrackerItemReadRepository.types';
import { withTempDir } from '../../support/temporary';

const node = 'daniel-primary-mbp';
const now = () => Date.parse('2026-12-19T12:00:00Z');
const signal = new AbortController().signal;

function checkoutWaitPolicy(
	store: TrackerPersistenceService,
	repo: string,
	checkoutBusy: () => boolean
) {
	const route = { repo, platform: 'macos' as const };
	return {
		node,
		timezone: 'Europe/Lisbon',
		now,
		chooseHost: () => ({ node, why: 'local' }),
		admit: trackerHostAdmission(store, {
			config: { repositories: { harness: route }, driver: '/usr/bin/true', maxConcurrent: 4 },
			routeFor: () => route,
			checkoutBusy,
			now
		}),
		pickModel: () => ({
			rung: { id: 'codex-high', cli: 'codex' as const, model: 'gpt-6.2-sol', effort: 'high' },
			kind: 'task',
			reason: 'fixture'
		}),
		retryModel: () => null
	};
}

function createCheckoutWaitFixture(root: string) {
	const db = new DatabaseSync(':memory:');
	const store = new TrackerPersistenceService(db, node, { now });
	let busy = true;
	const started: string[] = [];
	const policy = checkoutWaitPolicy(store, join(root, 'repo'), () => busy);
	const repository = new TrackerDispatchRepository(store, { now });
	const dispatcher = new TrackerDispatcherService(repository, policy);
	const items = new TrackerItemReadRepository(db, now);
	const runs = new TrackerRunReadRepository(db, node);
	const api = new TrackerLocalApiService(store, items, {
		runs,
		planLaunch: (fields) => ({ ...fields, launch_target: node })
	});
	const scheduler = new TrackerDispatchSchedulerService(repository, dispatcher, {
		policy,
		runner: {
			observe: async () => undefined,
			start: async ({ run, key }) => {
				started.push(run.item_id);
				return {
					type: 'session' as const,
					session: {
						itemId: run.item_id,
						key,
						id: `sess-${run.item_id}`,
						state: 'live' as const,
						startedAt: now()
					}
				};
			}
		}
	});
	const postItem = async (body: Record<string, unknown>) => {
		const res = await api.handle(
			new Request('http://127.0.0.1/items', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			})
		);
		const json = (await res.json()) as TrackerItem;
		expect(res.status, JSON.stringify(json)).toBe(201);
		return json;
	};
	return {
		db,
		items,
		runs,
		scheduler,
		started,
		postItem,
		setBusy: (next: boolean) => (busy = next)
	};
}

test('waiting launch shows checkout hold on item and does not count as a failed or timed-out dispatch', () =>
	withTempDir('hnt-checkout-wait-', async (root) => {
		const fx = createCheckoutWaitFixture(root);
		try {
			const repoItem = await fx.postItem({
				title: 'Repo task waiting on checkout',
				project: 'harness',
				auto: 'tok-repo'
			});
			const noRepoItem = await fx.postItem({
				title: 'Independent no-repo audit check',
				project: 'harness',
				no_repo: true,
				auto: 'tok-norepo'
			});
			expect(repoItem.checkout).toBeUndefined();
			expect(noRepoItem.checkout).toEqual({ mode: 'none' });

			await fx.scheduler.tick(signal);
			await fx.scheduler.tick(signal);
			expect(fx.started).toEqual([noRepoItem.id]);
			const status = fx.scheduler.runnerStatus();
			expect(status.last_error).toBeNull();
			expect(status.waiting[repoItem.id]).toBe(trackerHostCheckoutHold);

			const detail = readTrackerItemDetail(fx.items.get(repoItem.id), {
				runs: fx.runs,
				launchWait: (item) => ({
					computer: node,
					reason: fx.scheduler.runnerStatus().waiting[item.id] ?? 'ready'
				})
			});
			expect(detail.launch_status).toMatchObject({
				computer: node,
				reason: trackerHostCheckoutHold
			});
			expect(fx.runs.list({ itemId: repoItem.id })).toHaveLength(0);

			fx.setBusy(false);
			await fx.scheduler.tick(signal);
			expect(fx.started).toEqual([noRepoItem.id, repoItem.id]);
			const afterRuns = fx.runs.list({ itemId: repoItem.id });
			expect(afterRuns).toHaveLength(1);
			expect(afterRuns[0].state).toBe('running');
			expect(afterRuns[0].failure_reason).toBeNull();
		} finally {
			fx.db.close();
		}
	}));

test('checkout options normalize no-repo, sparse paths, reset to full, and reject unsafe inputs', () => {
	const ctx = { node, now: now(), candidates: [] };
	expect(trackerItemInput({ title: 'No repo', no_repo: true }, ctx).checkout).toEqual({
		mode: 'none'
	});
	expect(
		trackerItemInput({ title: 'Sparse', sparse: ['./docs/', 'src/a.ts,docs'] }, ctx).checkout
	).toEqual({ mode: 'sparse', paths: ['docs', 'src/a.ts'] });
	expect(normalizeTrackerCheckout('full')).toBeNull();
	expect(normalizeTrackerCheckout('none')).toBe('{"mode":"none"}');
	expect(() => trackerItemInput({ title: 'Bad', no_repo: true, sparse: ['docs'] }, ctx)).toThrow(
		/--no-repo conflicts with --sparse/
	);
	expect(() => normalizeTrackerCheckout({ mode: 'sparse', paths: ['../outside'] })).toThrow(
		/traversal/
	);
	expect(() => normalizeTrackerCheckout({ mode: 'sparse', paths: ['/etc/passwd'] })).toThrow(
		/relative/
	);
	expect(() => normalizeTrackerCheckout({ mode: 'sparse', paths: ['--option'] })).toThrow(
		/invalid sparse checkout path/
	);
});
