// @harness-uid u_xyoozv6qf7
import { listHomeForYou } from '$reports/lib/projects-sessions/hub-home/homeForYou';
import { buildHomeLiveOverview } from '$reports/lib/projects-sessions/hub-home/homeLiveOverview';
import { buildHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/homeTrackerProjection';
import type { OwnerHomeSnapshot } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { readTrackerQuotaUsage } from '$reports/lib/projects-sessions/project-overview/readTrackerQuotaUsage';
import { readTrackerSources } from '$reports/lib/projects-sessions/project-overview/projectOverviewTracker';
import type { QuotaSource } from './codexQuotaSource.types';
import { createHomeProviderReader } from './homeProviderReader';

/**
 * What this Mac answers when a device of the signed-in account asks for its Home view: the
 * Tracker work and sessions running here, and the provider quota it knows. It is read when asked
 * and travels only over the encrypted device connection, never through a stored copy.
 */
export function createHomeSnapshotReader(providerFile?: string, sources?: QuotaSource[]) {
	const providers = createHomeProviderReader(providerFile, sources);
	return async (): Promise<OwnerHomeSnapshot> => {
		const now = Date.now();
		const [readings, sources, quotaUsage] = await Promise.all([
			providers(now),
			readTrackerSources(fetch, true).catch(() => null),
			readTrackerQuotaUsage(fetch)
		]);
		const snapshot = buildHomeSnapshot(sources, readings, now);
		// Added here only: the uploaded copy is built without it and never carries every item.
		const live = sources && {
			liveOverview: {
				...buildHomeLiveOverview(sources, now),
				forYou: listHomeForYou(sources.items)
			}
		};
		return { ...snapshot, ...live, ...(quotaUsage && { quotaUsage }) };
	};
}
