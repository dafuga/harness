import type { TrackerBackupBucket } from '../backup/backupTypes';
import type { TrackerHubEnv } from '../../../models/projects-sessions/TrackerHub.types';
import type { JobStore } from '../store/jobFence.types';
import { TrackerBackupJobRunner } from '../backup/backupJobRunner';
import { runReviewedAsksTick } from '../reviews-drafts/reviewsDraftsRoutes';
import { createMockTimerSinks } from '../timers/mockTimerSinks';
import {
	createSqlTimerStorePort,
	TrackerHubTimerDispatcher,
	timerJobNames
} from '../timers/TrackerHubTimerDispatcher';
import { workerAdapters } from './workerAdapters';

export function rehearsal(env: TrackerHubEnv) {
	return (
		env.TRACKER_ENV === 'test' &&
		env.TRACKER_HUB_DO_NAME === 'workers-dev-test' &&
		![env.NODE_ENV, env.ENVIRONMENT].some(
			(value) => typeof value === 'string' && /^prod(uction)?$/i.test(value.trim())
		)
	);
}

export function backupDeps(storage: DurableObjectStorage, store: JobStore, env: TrackerHubEnv) {
	const bucket = env.TRACKER_BACKUPS as TrackerBackupBucket | undefined;
	if (!bucket || !store.jobs.run('backup', () => true)) return;
	const fence = workerAdapters(store, storage.sql).backup;
	return {
		bucket,
		runner: new TrackerBackupJobRunner({
			storage,
			bucket,
			fence,
			hub: store.node,
			holder: 'worker-backup'
		})
	};
}

export async function scheduledJobs(
	storage: DurableObjectStorage,
	store: JobStore,
	env: TrackerHubEnv
) {
	if (!rehearsal(env)) return;
	const { reviews, timers } = workerAdapters(store, storage.sql);
	if (timers.isWorkerOwned('reviews'))
		runReviewedAsksTick({
			sql: storage.sql,
			store,
			fence: reviews,
			holder: 'worker-reviews',
			now: Date.now
		});
	if (timerJobNames.some((job) => timers.isWorkerOwned(job))) {
		const dispatcher = new TrackerHubTimerDispatcher({
			storage,
			store: createSqlTimerStorePort(storage, store),
			fence: timers,
			alarm: storage,
			sinks: createMockTimerSinks({ TRACKER_ENV: 'test', TRACKER_TIMER_MOCK: '1' })
		});
		await dispatcher.dispatch();
	}
	await backupDeps(storage, store, env)?.runner.tick();
}
