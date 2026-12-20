// @harness-uid u_sbz3zzk4fx
import { executeSelectTestHost } from '../../output/built-factories/TestFactory/steps/select-test-host/select-test-host';
import { randomUUID } from 'node:crypto';
import type {
	TrackerPlacement,
	TrackerPlacementCandidate
} from '../../src/utils/projects-sessions/trackerMachine.types';
import { codePartAffinityKey, stableHostOrder } from './checkPrimaryHostCapacity';
import type {
	HostCandidateStatus,
	HostDispatchGate,
	HostLeaseHandle,
	HostLeaseTrackerLike,
	HostSelectionDecision,
	HostSelectionRequest
} from './checkPrimaryHostCapacity.types';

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

/** Select the preferred affine host if healthy and under its lease cap, or fall back to the next fitting host. */
export function selectCheckHost(req: HostSelectionRequest): HostSelectionDecision {
	const pool =
		req.browserRequired && req.allowedBrowserHosts
			? req.hosts.filter((host) => req.allowedBrowserHosts!.includes(host))
			: req.hosts;
	const ordered = stableHostOrder(req.partKey, pool);
	if (!ordered.length) {
		return {
			host: undefined,
			preferredHost: undefined,
			usedFallback: false,
			reason: 'No eligible hosts configured',
			candidates: []
		};
	}
	const byNode = new Map((req.placement?.ranked ?? []).map((entry) => [entry.node, entry]));
	const candidates = ordered.map((host, rank) =>
		evaluateCandidate(host, rank, byNode.get(host), req)
	);
	const preferred = candidates[0]!;
	const chosen = affineCandidate(req.partKey, candidates);
	if (!chosen) {
		return {
			host: undefined,
			preferredHost: preferred.host,
			usedFallback: false,
			reason: `No fitting host for ${req.partKey}: ${preferred.host} (${preferred.reason ?? 'unavailable'})`,
			candidates
		};
	}
	const usedFallback = chosen.affinityRank > 0;
	const reason = usedFallback
		? `Fallback from ${preferred.host} (${preferred.reason ?? 'busy'}) to ${chosen.host} for ${req.partKey}`
		: `Selected affine host ${chosen.host} for ${req.partKey}`;
	return { host: chosen.host, preferredHost: preferred.host, usedFallback, reason, candidates };
}

/** In-memory bounded parallel lease tracker enforcing per-host slot caps during dispatch. */
export class HostLeaseTracker implements HostLeaseTrackerLike {
	private readonly byHost = new Map<string, Set<string>>();

	activeCounts(): ReadonlyMap<string, number> {
		const snapshot = new Map<string, number>();
		for (const [host, ids] of this.byHost) if (ids.size > 0) snapshot.set(host, ids.size);
		return snapshot;
	}

	acquire(host: string, partKey: string, maxLeases: number): HostLeaseHandle | undefined {
		if (!host || !Number.isInteger(maxLeases) || maxLeases < 1) return undefined;
		let active = this.byHost.get(host);
		if (!active) {
			active = new Set();
			this.byHost.set(host, active);
		}
		if (active.size >= maxLeases) return undefined;
		const leaseId = randomUUID();
		active.add(leaseId);
		let released = false;
		return {
			host,
			partKey,
			leaseId,
			release: () => {
				if (released) return;
				released = true;
				active.delete(leaseId);
				if (active.size === 0) this.byHost.delete(host);
			}
		};
	}
}

/** Select a host using stable code-part affinity, capacity/availability gating, and bounded leases. */
export function selectPrimaryDispatchHost(
	partKey: string,
	placement: TrackerPlacement | undefined,
	gate?: HostDispatchGate
): HostSelectionDecision {
	return selectCheckHost({
		partKey,
		hosts: gate?.hosts ?? ['daniel-primary-mbp'],
		placement,
		activeLeases: gate?.leases?.activeCounts(),
		maxLeases: gate?.maxLeases,
		defaultMaxLeases: gate?.defaultMaxLeases ?? 1
	});
}

/** Check optional host capacity, placement affinity and bounded lease before dispatching to a peer. */
export async function acquireHostGateLease(
	host: string,
	gate: HostDispatchGate | undefined
): Promise<{ ok: boolean; release: () => void }> {
	if (!gate) return { ok: true, release: () => {} };
	if (gate.capacity && !(await gate.capacity()).admitted) return { ok: false, release: () => {} };
	const partKey = gate.partKey ?? codePartAffinityKey(`${host}:default`);
	if (gate.placement) {
		const decision = selectPrimaryDispatchHost(partKey, gate.placement, {
			...gate,
			hosts: gate.hosts ?? [host]
		});
		if (decision.host !== host) return { ok: false, release: () => {} };
	}
	if (!gate.leases) return { ok: true, release: () => {} };
	const maxLeases = gate.maxLeases?.get(host) ?? gate.defaultMaxLeases ?? 1;
	const lease = gate.leases.acquire(host, partKey, maxLeases);
	return lease ? { ok: true, release: lease.release } : { ok: false, release: () => {} };
}

function affineCandidate(partKey: string, candidates: HostCandidateStatus[]) {
	if (!candidates.every((c) => ['dcnuc3', 'harbor-mbp-2', 'daniel-primary-mbp'].includes(c.host)))
		return candidates.find((c) => c.fits);
	const { placementDecision } = executeSelectTestHost({
		placementRequest: {
			partKey,
			kind: 'factory',
			runtime: 'contract',
			candidates: candidates.map((c) => ({
				node: c.host,
				allowed: c.available,
				status: c.fits ? 'ok' : 'busy',
				fits: c.fits,
				freeSlots: Math.max(0, c.maxLeases - c.activeLeases)
			}))
		}
	});
	return candidates.find((c) => c.host === placementDecision.host);
}
