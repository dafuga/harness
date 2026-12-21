import type {
	TrackerPlacement,
	TrackerPlacementCandidate
} from '../../src/utils/projects-sessions/trackerMachine.types';
import type { HostCandidateStatus, HostSelectionRequest } from './checkPrimaryHostCapacity.types';

function hostLeaseLimit(host: string, req: HostSelectionRequest): number {
	const configured = req.maxLeases?.get(host) ?? req.defaultMaxLeases ?? 1;
	return Number.isInteger(configured) && configured >= 1 ? configured : 0;
}

function candidateFailure(
	entry: TrackerPlacementCandidate | undefined,
	placement: TrackerPlacement | undefined,
	activeLeases: number,
	maxLeases: number
): { available: boolean; reason: string } | undefined {
	if (!placement) return { available: false, reason: 'placement unavailable' };
	if (!entry) return { available: false, reason: 'host not reported' };
	if (entry.status !== 'ok') return { available: false, reason: `host ${entry.status}` };
	if (!entry.fits) {
		const detail = entry.reasons[0]
			? `capacity insufficient (${entry.reasons[0]})`
			: 'capacity insufficient';
		return { available: true, reason: detail };
	}
	if (maxLeases < 1 || activeLeases >= maxLeases)
		return { available: true, reason: `lease cap reached (${activeLeases}/${maxLeases})` };
	return undefined;
}

export function evaluateCandidate(
	host: string,
	affinityRank: number,
	entry: TrackerPlacementCandidate | undefined,
	req: HostSelectionRequest
): HostCandidateStatus {
	const activeLeases = req.activeLeases?.get(host) ?? 0;
	const maxLeases = hostLeaseLimit(host, req);
	const failure = candidateFailure(entry, req.placement, activeLeases, maxLeases);
	return failure
		? { host, affinityRank, ...failure, fits: false, activeLeases, maxLeases }
		: { host, affinityRank, available: true, fits: true, activeLeases, maxLeases };
}
