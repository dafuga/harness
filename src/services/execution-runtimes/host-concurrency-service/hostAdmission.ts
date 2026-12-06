// @harness-uid u_la7glsomd3
import type {
	HostAdmissionSample,
	HostConcurrencyState
} from '../resource-queue-service/HostConcurrencyRepository.types';

export const hostAdmissionInterval = 15_000;
const agentMemoryMB = 614;
const memoryReserve = 0.15;
const sustainedOverloadMs = 120_000;

export function readHostAdmission(
	state: HostConcurrencyState,
	now: number,
	sampleHost: () => HostAdmissionSample
) {
	const current = (state.launcher?.count ?? 0) + Object.keys(state.modules).length;
	return capacityAt(state, current, now, sampleHost);
}

function capacityAt(
	state: HostConcurrencyState,
	current: number,
	now: number,
	sampleHost: () => HostAdmissionSample
) {
	resetClockIfNeeded(state, now);
	let reason = state.reason;
	if (!state.sample || now - (state.sampledAt ?? -Infinity) >= hostAdmissionInterval) {
		const sample = sampleHost();
		if (sample.load > 2 * sample.cores) state.overloadSince ??= now;
		else delete state.overloadSince;
		reason = admissionHold(sample, state, now);
		state.target = admissionTarget(current, state.target, sample, reason);
		state.sample = sample;
		state.sampledAt = now;
		state.reason = reason;
	}
	const paced = now - (state.lastAdmission ?? -Infinity) >= hostAdmissionInterval;
	return {
		sessions: { current, target: Math.max(current, state.target) },
		freeSlots: Number(!reason && paced && current < state.target),
		reason
	};
}

function admissionHold(sample: HostAdmissionSample, state: HostConcurrencyState, now: number) {
	const { totalMB, availableMB, pressure, swapMB, load, cores } = sample;
	if (swapMB === null || ![totalMB, availableMB, swapMB, load, cores].every(Number.isFinite))
		return 'host memory or CPU telemetry is unavailable';
	if (pressure !== 'normal') return `memory pressure is ${pressure}`;
	if (state.sample?.swapMB != null && swapMB > state.sample.swapMB) return 'swap is growing';
	if (availableMB - totalMB * memoryReserve < agentMemoryMB)
		return 'RAM above the 15% reserve cannot fit a worker';
	if (now - (state.overloadSince ?? now) >= sustainedOverloadMs)
		return 'sustained CPU load exceeds twice the core count';
	return undefined;
}

function admissionTarget(
	current: number,
	previous: number,
	sample: HostAdmissionSample,
	reason?: string
) {
	if (reason) return current;
	if (sample.load < 1.5 * sample.cores) return current + 1;
	return Math.min(current + 1, Math.max(current, previous));
}

function resetClockIfNeeded(state: HostConcurrencyState, now: number) {
	if (state.sampledAt !== undefined && now < state.sampledAt) {
		delete state.sampledAt;
		delete state.lastAdmission;
		delete state.overloadSince;
	}
}
