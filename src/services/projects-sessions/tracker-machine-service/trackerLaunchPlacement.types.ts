// @harness-uid u_5hr7siszzq
import type { TrackerTaskTable } from '../../../utils/agents-providers/parseTrackerModelStatus.types';
import type { TrackerWorkDemand } from '../../../utils/projects-sessions/trackerMachine.types';
import type { TrackerMachineService } from '../TrackerMachineService';

export type TrackerPlacementReservation = TrackerWorkDemand & { sessions: number };

export type TrackerPlacedLaunch = { node: string; why: string; demand: TrackerWorkDemand };

export type TrackerFleetView = {
	machines: TrackerMachineService;
	/** The latest fleet reports, with each launcher's routes and free slots. */
	samples(): readonly unknown[];
	now(): number;
	taskTable?(): TrackerTaskTable | undefined;
};

export type PlacementCapacity =
	| {
			freeSlots: number;
			projects: Record<string, { repo?: string } | unknown>;
			generalWorkspace?: boolean;
			capabilities?: {
				museKey?: boolean;
				dockerDaemon?: boolean;
				workflowPush?: Record<
					string,
					{ state: 'authorized' | 'denied' | 'unknown'; identity: string }
				>;
			};
			museReady?: boolean;
	  }
	| null
	| undefined;
