// @harness-uid u_bl6xl2h4a3
import { TrackerBuildJobService } from '../TrackerBuildJobService';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import { createTrackerSpokeRequester } from '../TrackerSpokeSyncService';
import { trackerBuildJobWorker } from '../tracker-build-jobs/trackerBuildJobWorker';
import { trackerBuildJobPath } from '../tracker-build-jobs/trackerBuildJobWire';
import type { TrackerBuildJobExchange } from '../tracker-build-jobs/trackerBuildJobs.types';

export function composeTrackerBuildJobs(
	{
		role,
		store,
		machines,
		now,
		fleetSamples
	}: Pick<TrackerNativeRuntimeService, 'role' | 'store' | 'machines' | 'now' | 'fleetSamples'>,
	options: TrackerNativeRuntimeOptions
) {
	if (options.hostEffectsHeld) return {};
	const authority =
		role === 'hub' && fleetSamples
			? new TrackerBuildJobService(store, { machines, now, samples: fleetSamples })
			: undefined;
	const exchange: TrackerBuildJobExchange | undefined = authority
		? async (request) => authority.exchange(store.node, request)
		: remoteBuildJobs(store, options);
	return {
		authority,
		worker:
			exchange && options.buildJobRunner && trackerBuildJobWorker(exchange, options.buildJobRunner)
	};
}

function remoteBuildJobs(
	store: TrackerNativeRuntimeService['store'],
	options: TrackerNativeRuntimeOptions
): TrackerBuildJobExchange | undefined {
	const link = options.links?.find((entry) => (entry.link ?? 'hub') === 'hub');
	if (!link) return undefined;
	return (input, signal) =>
		createTrackerSpokeRequester({
			...link,
			store,
			transport: (request) => link.transport(request, signal)
		})({ method: 'POST', pathAndQuery: trackerBuildJobPath, body: JSON.stringify(input) }, 15_000);
}
