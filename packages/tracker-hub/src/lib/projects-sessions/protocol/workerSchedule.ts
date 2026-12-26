import type { TimerDispatcherOptions } from '../timers/timerInternals.types';
import type { TrackerBackupBucket } from '../backup/backupTypes';
import type { TrackerHubEnv } from '../../../models/projects-sessions/TrackerHub.types';
import type { JobStore } from '../store/jobFence.types';
import { TrackerBackupJobRunner } from '../backup/BackupServerFactory.runner';
import { runReviewedAsksTick } from '../reviews-drafts/reviewsDraftsRoutes';
import { createMockTimerSinks } from '../timers/mockTimerSinks';
import {
	createSqlTimerStorePort,
	TrackerHubTimerDispatcher,
	timerJobNames
} from '../timers/TrackerHubTimerDispatcher';
import { workerAdapters } from './workerAdapters';

export function jobsEnabled(env: TrackerHubEnv) {
	return (
		rehearsal(env) ||
		(env.TRACKER_HUB_DO_NAME === 'authoritative' &&
			(env.TRACKER_ENV === undefined || env.TRACKER_ENV === 'production'))
	);
}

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
	env: TrackerHubEnv,
	production?: () => TimerDispatcherOptions['sinks']
) {
	if (!jobsEnabled(env)) return;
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
			sinks: rehearsal(env) ? rehearsalSinks(env) : (production?.() ?? unavailableSinks())
		});
		await dispatcher.dispatch();
	}
	await backupDeps(storage, store, env)?.runner.tick();
}

/** The optional rehearsal service receives synthetic effects without any public network fallback. */
function rehearsalSinks(env: TrackerHubEnv) {
	const sinks = createMockTimerSinks({ TRACKER_ENV: 'test', TRACKER_TIMER_MOCK: '1' });
	const receiver = rehearsalReceiver(env);
	if (!receiver) return sinks;
	const origin = 'https://tracker-sink.invalid';
	const post = async (url: string, effect: unknown) => {
		const response = await receiver.fetch(url, {
			method: 'POST',
			redirect: 'manual',
			headers: { 'content-type': 'application/json' },
			body: JSON.stringify(effect)
		});
		return response.ok;
	};
	sinks.setSubscriptions([
		{ endpoint: origin + '/web-push', keys: { p256dh: 'mock', auth: 'mock' } }
	]);
	sinks.webPush.send = async ({ endpoint }, message) =>
		(await post(endpoint, message)) ? 'delivered' : 'failed';
	sinks.reminders.deliver = async (delivery) => ({
		ok: await post(origin + '/reminders', delivery)
	});
	sinks.process.enqueueRunIntent = async (intent) => {
		if (!(await post(origin + '/recurring', intent)))
			throw new Error('[MOCK] Recurring sink rejected intent');
	};
	return sinks;
}

export function rehearsalReceiver(env: TrackerHubEnv) {
	return rehearsal(env)
		? (env.TRACKER_REHEARSAL_SINK as { fetch: typeof fetch } | undefined)
		: undefined;
}

function unavailableSinks(): TimerDispatcherOptions['sinks'] {
	const unavailable = async (): Promise<never> => {
		throw new Error('Production delivery unavailable');
	};
	return {
		webPush: { readSenderView: unavailable, send: unavailable, reportDelivery: unavailable },
		reminders: { deliver: unavailable },
		process: { enqueueRunIntent: unavailable }
	};
}
