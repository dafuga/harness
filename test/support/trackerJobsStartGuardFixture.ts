import { expect, vi } from 'vitest';
import { TrackerDispatchRepository } from '../../src/repositories/projects-sessions/TrackerDispatchRepository';
import { persistDispatchRun } from '../../src/repositories/projects-sessions/tracker-dispatch-repository/dispatchRunRows';
import { TrackerRunReadRepository } from '../../src/repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerDispatchRunner } from '../../src/services/projects-sessions/TrackerDispatchSchedulerService.types';
import type { TrackerPersistenceService } from '../../src/services/projects-sessions/TrackerPersistenceService';
import { trackerJobsRuntime } from '../../src/services/projects-sessions/tracker-node-service/trackerJobsRuntime';
import { primary } from './trackerDispatcherFixture';
import { authority, synced, synthetic402Policy } from './trackerJobsAuthority';

function seedDueTask(store: TrackerPersistenceService, itemId: string, auto: string) {
	store.writeMeta({ harness_automatic_launch_slots: '[]' });
	store.appendLocal({
		itemId,
		fields: {
			title: `Task ${itemId}`,
			kind: 'task',
			status: 'open',
			computer: primary,
			auto,
			launch_source: 'automatic',
			launch_target: primary
		}
	});
}

function replayLatestAsQueued(store: TrackerPersistenceService, itemId: string, now: number) {
	store.writeMeta({ harness_automatic_launch_slots: '[]' });
	const repo = new TrackerDispatchRepository(store, { now: () => now });
	const latest = repo.readSnapshot(itemId).runs.at(-1)!;
	persistDispatchRun(
		store,
		{
			...latest,
			state: 'finished',
			outcome: 'abandoned',
			ended_at: now,
			revision: latest.revision + 1
		},
		primary
	);
	persistDispatchRun(
		store,
		{
			...latest,
			id: latest.id + 100,
			state: 'queued',
			outcome: null,
			failure_reason: null,
			queued_at: now - 16_000,
			dispatch_at: undefined,
			started_at: null,
			ended_at: null,
			session_id: null,
			host_session_id: undefined,
			tmux: null,
			revision: 0
		},
		primary
	);
	return latest.id + 100;
}

function createClock() {
	let localTime = 1_800_000_000_000;
	let hubTime = localTime;
	return {
		localNow: () => localTime,
		hubNow: () => hubTime,
		stepBoth: (ms: number) => {
			localTime += ms;
			hubTime += ms;
		},
		stepHub: (ms: number) => (hubTime += ms)
	};
}

function createStartGuardRunner(localNow: () => number) {
	const started: Array<{ itemId: string; token: string; attempt: number }> = [];
	const start = vi.fn<TrackerDispatchRunner['start']>(async ({ run, key }) => {
		started.push({ itemId: run.item_id, token: run.auto_token, attempt: run.attempt });
		return {
			type: 'session',
			session: { key, id: `sess-${run.id}`, state: 'live', startedAt: localNow() }
		};
	});
	const observe = vi.fn<TrackerDispatchRunner['observe']>(async (run) =>
		run.attempt === 1
			? {
					type: 'monitor',
					session: 'exited',
					exitCode: 1,
					diagnostic: 'Error: Muse HTTP 402 billing_error'
				}
			: undefined
	);
	return { started, runner: { start, observe } };
}

function startGuardJobsOptions(
	link: ReturnType<typeof authority>['link'],
	localNow: () => number,
	runner: TrackerDispatchRunner
) {
	return {
		node: primary,
		role: 'spoke' as const,
		links: [link],
		requestedJobs: ['starts'],
		jobs: (owns: (job: string) => boolean) => ({
			node: primary,
			role: 'hub' as const,
			now: localNow,
			ownsJob: owns,
			dispatch: {
				policy: synthetic402Policy(localNow),
				scheduleDue: true,
				due: () => ({ enabled: true, paused: false, adapterDue: true, localDue: true }),
				runner
			}
		})
	};
}

export async function setupJobsRuntimeStartGuard() {
	const clock = createClock();
	const hub = authority(clock.hubNow);
	const data = await synced(clock.localNow);
	const { started, runner } = createStartGuardRunner(clock.localNow);
	const stop = new AbortController();
	const jobs = trackerJobsRuntime(
		data.runtime,
		startGuardJobsOptions(hub.link, clock.localNow, runner),
		vi.fn()
	);
	if (!jobs) throw new Error('Missing jobs');
	const running = jobs.run(stop.signal);
	await expect.poll(() => jobs.current('/autolaunch')).toBeDefined();
	const runtime = jobs.current('/autolaunch')!;
	const runs = new TrackerRunReadRepository(data.runtime.store.database, primary);
	const tick = () => runtime.scheduler!.tick(stop.signal);
	const tickUntil = (ready: () => boolean) =>
		expect.poll(async () => (await tick(), ready())).toBe(true);
	return {
		clock,
		runs,
		started,
		tick,
		seedDue: (itemId: string, auto: string) => seedDueTask(data.runtime.store, itemId, auto),
		replayLatest: (itemId: string) =>
			replayLatestAsQueued(data.runtime.store, itemId, clock.localNow()),
		runFallback: async (itemId: string, auto: string) => {
			seedDueTask(data.runtime.store, itemId, auto);
			await tickUntil(() => started.length === 1);
			await tickUntil(() => runs.list({ itemId }).length === 2);
			clock.stepBoth(16_000);
			await tick();
		},
		failureOf: (itemId: string, runId?: number) => {
			const list = runs.list({ itemId });
			return (runId ? list.find((r) => r.id === runId) : list.at(-1))?.failure_reason;
		},
		close: async () => {
			stop.abort();
			await running;
			await data.close();
		}
	};
}
