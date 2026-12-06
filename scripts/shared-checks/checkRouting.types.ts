// @harness-uid u_sbz3zzk4fx
import type { TrackerPlacement } from '../../src/utils/projects-sessions/trackerMachine.types';
import type { CheckRequest, CheckResult } from './sharedCheck.types';

export interface CheckRouteInput {
	placement: TrackerPlacement;
	localNode?: string;
	localSlotsUsed: number;
	localCapacity: number;
	neededSlots: number;
	release: boolean;
}

export interface RemoteCheckOutcome {
	target: string;
	result: CheckResult & { commit?: string };
}

export interface CheckRouter {
	localNode?: string;
	place?: (kind: 'build' | 'browser-tests') => TrackerPlacement | undefined;
	dispatch?: (target: string, request: CheckRequest) => RemoteCheckOutcome | undefined;
}
