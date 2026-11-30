// @harness-uid u_47p4ljwkx5
import type { TrackerPlacementRequest, TrackerWorkDemand } from './trackerMachine.types';

export type TrackerWorkPreference = { score: number; reason?: string };

export interface FitHoldInput {
	demand: TrackerWorkDemand;
	free: TrackerWorkDemand;
	request: TrackerPlacementRequest;
	slots?: number;
}
