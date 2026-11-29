// @harness-uid u_bl6xl2h4a3
import type { TrackerPersistenceService } from '../TrackerPersistenceService';
import type { TrackerRunReadRepository } from '../../../repositories/projects-sessions/TrackerRunReadRepository';
import type { TrackerNativeRuntimeOptions } from '../TrackerNativeRuntimeService.types';
import type { TrackerDispatchSchedulerService } from '../TrackerDispatchSchedulerService';
import type { TrackerHubMachineStore } from '../TrackerHubSyncService.types';
import type { TrackerMachineService } from '../TrackerMachineService';

import type { trackerDeviceSignInRegistry } from './trackerDeviceSignInRegistry';

export type TrackerTelemetryParts = {
	machines: TrackerMachineService;
	deviceSignIns: ReturnType<typeof trackerDeviceSignInRegistry>;
	/** Only a hub has a fleet store to record into. */
	fleet?: TrackerHubMachineStore;
	scheduler?: TrackerDispatchSchedulerService;
};

export type TrackerTelemetryExchange = Omit<TrackerTelemetryParts, 'fleet'> & {
	store: TrackerPersistenceService;
	runs: TrackerRunReadRepository;
	options: TrackerNativeRuntimeOptions;
	link: NonNullable<TrackerNativeRuntimeOptions['links']>[number];
};
