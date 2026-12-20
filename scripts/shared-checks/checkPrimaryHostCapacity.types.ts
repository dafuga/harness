// @harness-uid u_sbz3zzk4fx
import type { TrackerPlacement } from '../../src/utils/projects-sessions/trackerMachine.types';

export interface HostDemand {
	cpus: number;
	memoryMiB: number;
}

export interface CapacityDecision {
	admitted: boolean;
	availableCpu: number;
	availableMemoryMiB: number;
	reason?: string;
}

export interface HostCandidateStatus {
	host: string;
	affinityRank: number;
	available: boolean;
	fits: boolean;
	activeLeases: number;
	maxLeases: number;
	reason?: string;
}

export interface HostSelectionRequest {
	partKey: string;
	hosts: readonly string[];
	placement: TrackerPlacement | undefined;
	activeLeases?: ReadonlyMap<string, number>;
	maxLeases?: ReadonlyMap<string, number>;
	defaultMaxLeases?: number;
	browserRequired?: boolean;
	allowedBrowserHosts?: readonly string[];
}

export interface HostSelectionDecision {
	host: string | undefined;
	preferredHost: string | undefined;
	usedFallback: boolean;
	reason: string;
	candidates: HostCandidateStatus[];
}

export interface HostLeaseHandle {
	host: string;
	partKey: string;
	leaseId: string;
	release: () => void;
}

export interface HostLeaseTrackerLike {
	activeCounts: () => ReadonlyMap<string, number>;
	acquire: (host: string, partKey: string, maxLeases: number) => HostLeaseHandle | undefined;
}

export interface HostDispatchGate {
	partKey?: string;
	hosts?: readonly string[];
	placement?: TrackerPlacement;
	leases?: HostLeaseTrackerLike;
	maxLeases?: ReadonlyMap<string, number>;
	defaultMaxLeases?: number;
	capacity?: () => CapacityDecision | Promise<CapacityDecision>;
}

export interface PullNucGuards {
	check?: () => void;
	admit?: () => CapacityDecision | Promise<CapacityDecision>;
	leases?: HostLeaseTrackerLike;
	maxLeases?: number;
	host?: string;
}
