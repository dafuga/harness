import type { E2eProfileName } from '../../validators/verification-evidence/E2eConfig.types';
import type { NetworkProfileSpec } from './networkProfiles.types';

const FLAKY_SCHEDULE = [
	{ online: true, durationMs: 20_000 },
	{ online: false, durationMs: 5_000 },
	{ online: true, durationMs: 20_000 },
	{ online: false, durationMs: 45_000 }
] as const;

export const NETWORK_PROFILES: Readonly<Record<E2eProfileName, NetworkProfileSpec>> = {
	'good-lte': {
		name: 'good-lte',
		baseLatencyMs: 130,
		jitterMs: 70,
		downBytesPerSec: 1_010_000,
		upBytesPerSec: 169_000,
		stallChance: 0,
		stallMs: 0,
		dropChance: 0,
		dropAfterBytes: 0,
		hangChance: 0,
		offline: false,
		deadZone: false
	},
	'bad-lte': {
		name: 'bad-lte',
		baseLatencyMs: 428,
		jitterMs: 270,
		downBytesPerSec: 180_000,
		upBytesPerSec: 84_000,
		stallChance: 0.05,
		stallMs: 1_000,
		dropChance: 0,
		dropAfterBytes: 0,
		hangChance: 0,
		offline: false,
		deadZone: false
	},
	'3g': {
		name: '3g',
		baseLatencyMs: 1_820,
		jitterMs: 360,
		downBytesPerSec: 50_000,
		upBytesPerSec: 50_000,
		stallChance: 0,
		stallMs: 0,
		dropChance: 0,
		dropAfterBytes: 0,
		hangChance: 0,
		offline: false,
		deadZone: false
	},
	flaky: {
		name: 'flaky',
		baseLatencyMs: 428,
		jitterMs: 270,
		downBytesPerSec: 180_000,
		upBytesPerSec: 84_000,
		stallChance: 0.1,
		stallMs: 3_000,
		dropChance: 0.1,
		dropAfterBytes: 8_192,
		hangChance: 0.02,
		offline: false,
		deadZone: false,
		schedule: FLAKY_SCHEDULE
	},
	offline: {
		name: 'offline',
		baseLatencyMs: 0,
		jitterMs: 0,
		downBytesPerSec: 0,
		upBytesPerSec: 0,
		stallChance: 0,
		stallMs: 0,
		dropChance: 1,
		dropAfterBytes: 0,
		hangChance: 0,
		offline: true,
		deadZone: false
	},
	'dead-zone': {
		name: 'dead-zone',
		baseLatencyMs: 0,
		jitterMs: 0,
		downBytesPerSec: 0,
		upBytesPerSec: 0,
		stallChance: 0,
		stallMs: 0,
		dropChance: 0,
		dropAfterBytes: 0,
		hangChance: 1,
		offline: false,
		deadZone: true
	}
};

/** Deterministic Mulberry32 PRNG returning floats in [0, 1). */
export function seededRandom(seed: number): () => number {
	let state = seed >>> 0;
	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = Math.imul(state ^ (state >>> 15), 1 | state);
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
		return ((t ^ (t >>> 14)) >>> 0) / 4_294_967_296;
	};
}

/** Look up a canonical named network profile. */
export function getNetworkProfile(name: E2eProfileName): NetworkProfileSpec {
	return NETWORK_PROFILES[name];
}

/** Return true when a scheduled profile is currently in an offline phase. */
export function isScheduleOffline(profile: NetworkProfileSpec, elapsedMs: number): boolean {
	if (profile.offline) return true;
	const schedule = profile.schedule;
	if (!schedule || schedule.length === 0) return false;
	const cycleMs = schedule.reduce((sum, phase) => sum + phase.durationMs, 0);
	if (cycleMs <= 0) return false;
	let offset = ((elapsedMs % cycleMs) + cycleMs) % cycleMs;
	for (const phase of schedule) {
		if (offset < phase.durationMs) return !phase.online;
		offset -= phase.durationMs;
	}
	return false;
}
