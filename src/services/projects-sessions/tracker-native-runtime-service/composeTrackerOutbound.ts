// @harness-uid u_bl6xl2h4a3
import { TrackerNotificationQueueRepository } from '../../../repositories/projects-sessions/TrackerNotificationQueueRepository';
import { TrackerNotificationSourceRepository } from '../../../repositories/projects-sessions/TrackerNotificationSourceRepository';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import { TrackerNotificationService } from '../TrackerNotificationService';
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import { composeTrackerWebPush } from './composeTrackerWebPush';
import { configuredTrackerReminderHost } from './configuredTrackerReminderHost';
import { configuredTrackerDestinations } from './configuredTrackerDestinations';
import { reportTrackerCallbackSkip } from './trackerHostWatchdogAlerts';

/** What the node sends out: its notification outbox and Daniel's browser notifications. */
export function composeTrackerOutbound(
	store: TrackerPersistenceService,
	options: TrackerNativeRuntimeOptions
) {
	const notification = configuredTrackerReminderHost(options);
	const { resolveDestination, legacyDestinations, queue, ...delivery } = notification ?? {};
	const resolve = resolveDestination ?? configuredTrackerDestinations(legacyDestinations ?? {});
	const now = options.now ?? Date.now;
	const source = new TrackerNotificationSourceRepository(store, {
		timeZone: options.timeZone ?? 'Europe/Lisbon',
		resolveDestination: resolve
	});
	const service =
		notification &&
		new TrackerNotificationService({
			...delivery,
			destinations: notification.destinations,
			role: options.role,
			now,
			onCallbackSkipped: reportTrackerCallbackSkip(store),
			queue:
				queue ??
				new TrackerNotificationQueueRepository(store.database, {
					resolveDestination: resolve,
					now
				}),
			source
		});
	return [service, composeTrackerWebPush(store, options), source] as const;
}
