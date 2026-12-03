// @harness-uid u_bl6xl2h4a3
import { reviewIncomingAdds } from '../tracker-node-service/trackerDuplicateAdd';
import { trackerLandingAuthority } from '../tracker-hub-sync/trackerLandingQueue';
import { trackerAreaAuthority } from '../tracker-hub-sync/trackerAreaClaim';
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import { TrackerHubSyncService } from '../TrackerHubSyncService';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import type { TrackerNativeRuntimeService } from '../TrackerNativeRuntimeService';
import { trackerHubMachines } from './nativeTrackerLinks';
import { trackerHubDuePolicy } from './trackerAutolaunchAdmin';
import type { composeTrackerDispatch } from './nativeTrackerDispatch';
import { composeTrackerBuildJobs } from './composeTrackerBuildJobs';

export function composeTrackerResponder(
	runtime: TrackerNativeRuntimeService,
	runs: TrackerRunReadRepository,
	options: TrackerNativeRuntimeOptions,
	composed: Pick<
		ReturnType<typeof composeTrackerDispatch>,
		'permitAutomatic' | 'permitDue' | 'scheduler'
	>
) {
	const { store, machines } = runtime;
	const { syncResponder, role, now = Date.now } = options;
	const { authority, worker: buildJobs } = composeTrackerBuildJobs(runtime, options);
	if (!syncResponder) return { buildJobs, sync: undefined };
	const modelStatusFile = options.ladderConfig?.autolaunch?.modelStatusFile;
	const duePolicy = role === 'hub' ? trackerHubDuePolicy(store, now, modelStatusFile) : undefined;
	const { scheduler, ...permits } = composed;
	const sync = new TrackerHubSyncService({
		// A spoke's responder serves its Mac peer, which exchanges run history while the hub is down.
		runs: () => runs,
		duePolicy,
		...permits,
		...syncResponder,
		buildJobs: authority,
		reviewIncomingAdds: role === 'hub' ? (ids) => reviewIncomingAdds(store, ids, now) : undefined,
		landing: role === 'hub' ? trackerLandingAuthority(store, now) : undefined,
		claimAreas: role === 'hub' ? trackerAreaAuthority(store) : undefined,
		outgoingDrafts: runtime.outgoingDrafts.service,
		machines:
			syncResponder.machines &&
			trackerHubMachines(syncResponder.machines, runs, options, { machines, scheduler }),
		store
	});
	return { buildJobs, sync };
}
