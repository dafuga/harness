// @harness-uid u_bl6xl2h4a3
import { TrackerItemReadRepository } from '../../../repositories/projects-sessions/TrackerItemReadRepository';
import { TrackerNotificationQueueRepository } from '../../../repositories/projects-sessions/TrackerNotificationQueueRepository';
import { TrackerNotificationSourceRepository } from '../../../repositories/projects-sessions/TrackerNotificationSourceRepository';
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerLocalApiService } from '../TrackerLocalApiService';
import { TrackerPhoneReplicaService } from '../TrackerPhoneReplicaService';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import { TrackerNotificationService } from '../TrackerNotificationService';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import type { composeTrackerRecurrence } from './composeTrackerRecurrence';
import { trackerItemViews } from './trackerLaunchWait';
import { composeTrackerWatches } from './composeTrackerWatches';
import { configuredTrackerReminderHost } from './configuredTrackerReminderHost';
import { configuredTrackerDestinations } from './configuredTrackerDestinations';
import { watchTrackerStalls } from './trackerStallRetros';

export function composeItemApi(
	runtime: TrackerNativeRuntimeService,
	runs: TrackerRunReadRepository,
	options: TrackerNativeRuntimeOptions,
	extras: {
		recurring?: ReturnType<typeof composeTrackerRecurrence>;
		dispatch?: TrackerNativeRuntimeOptions['dispatch'];
	}
) {
	const { recurring, dispatch } = extras;
	const { store, now: runtimeNow } = runtime;
	const items = new TrackerItemReadRepository(store.database, runtimeNow);
	startStallWatcher(runtime, options);
	return new TrackerLocalApiService(store, items, {
		...options,
		phoneReplica: composePhoneReplica(runtime, options),
		...trackerItemViews(runtime, dispatch?.policy.pickModel),
		reject: runtime.dispatch && ((id, reason) => runtime.dispatch!.reject(id, reason)),
		runs,
		machines: runtime.machines,
		jobs: recurring?.jobs,
		watches: composeTrackerWatches(store, items, runtimeNow, options.watchAdapters),
		recurring: {
			role: options.role,
			history: recurring && ((id, limit) => recurring.repo.history(id, limit))
		}
	});
}

function startStallWatcher(
	runtime: TrackerNativeRuntimeService,
	{ role, planLaunch, validateModel }: TrackerNativeRuntimeOptions
) {
	if (role !== 'hub' || runtime.hostEffectsHeld) return;
	const retroLaunch = runtime.watchdog?.chiefOfStaff ? planLaunch : undefined;
	watchTrackerStalls(runtime.store, { planLaunch: retroLaunch, validateModel });
}

function composePhoneReplica(
	runtime: TrackerNativeRuntimeService,
	{ role, ownsJob, phoneWrite }: TrackerNativeRuntimeOptions
) {
	if (role !== 'hub' || ownsJob?.('phone-replica') === false) return undefined;
	return new TrackerPhoneReplicaService(runtime.store, runtime.now, phoneWrite);
}

export function validateLinks({
	links = [],
	role,
	recurring,
	notification
}: TrackerNativeRuntimeOptions): void {
	if (role === 'hub' && links.length) throw new TypeError('A Tracker hub cannot have spoke links');
	if (recurring && (role !== 'hub' || !notification?.webhook))
		throw new TypeError('Tracker recurrence needs a hub with a configured notification outbox');
	const kinds = new Set(links.map((link) => link.link ?? 'hub'));
	if (kinds.size !== links.length) throw new TypeError('Duplicate Tracker spoke link');
}

export function composeNotifications(
	store: TrackerPersistenceService,
	options: TrackerNativeRuntimeOptions
) {
	const notification = configuredTrackerReminderHost(options);
	if (!notification) return undefined;
	const { resolveDestination, legacyDestinations, queue, ...delivery } = notification;
	const resolve = resolveDestination ?? configuredTrackerDestinations(legacyDestinations ?? {});
	const now = options.now ?? Date.now;
	return new TrackerNotificationService({
		...delivery,
		ownsJob: options.ownsJob,
		role: options.role,
		now,
		queue:
			queue ??
			new TrackerNotificationQueueRepository(store.database, { resolveDestination: resolve, now }),
		source: new TrackerNotificationSourceRepository(store, {
			timeZone: options.timeZone ?? 'Europe/Lisbon',
			resolveDestination: resolve
		})
	});
}
