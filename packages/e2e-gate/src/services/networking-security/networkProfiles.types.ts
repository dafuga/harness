import type {
	E2eAllowedOrigin,
	E2eProfileName
} from '../../validators/verification-evidence/E2eConfig.types';

export interface NetworkSchedulePhase {
	online: boolean;
	durationMs: number;
}

export interface NetworkProfileSpec {
	name: E2eProfileName;
	baseLatencyMs: number;
	jitterMs: number;
	downBytesPerSec: number;
	upBytesPerSec: number;
	stallChance: number;
	stallMs: number;
	dropChance: number;
	dropAfterBytes: number;
	hangChance: number;
	offline: boolean;
	deadZone: boolean;
	schedule?: readonly NetworkSchedulePhase[];
}

export interface NetworkShapeRule {
	pathPattern: string;
	latencyMs?: number;
	drop?: boolean;
	status?: number;
}

export interface NetworkGateStats {
	profile: E2eProfileName;
	seed: number;
	offline: boolean;
	requests: number;
	bytesDown: number;
	bytesUp: number;
	shaped: number;
	dropped: number;
	stalled: number;
	hung: number;
}

export interface Fault503Rule {
	rate: number;
	pathPrefix: string;
	method?: string;
	status?: number;
	retryAfterSeconds?: number;
	seed?: number;
}

export interface MissingFileRule {
	pathPattern: string;
	status: 404 | 410;
	times?: number;
}

export interface JsonTransformRule {
	pathPattern: string;
	matchField: string;
	matchValue: string;
	patch: Record<string, unknown>;
}

export interface FaultOriginConfig {
	http503?: Fault503Rule | null;
	missingFiles?: MissingFileRule[];
	jsonTransforms?: JsonTransformRule[];
}

export interface OriginRequestLogEntry {
	t: string;
	method: string;
	path: string;
	query: string;
	status: number;
	durationMs: number;
	injected: string | null;
}

export interface E2eNetworkGateOptions {
	host?: string;
	port?: number;
	controlPort?: number;
	profile?: E2eProfileName;
	seed?: number;
	allowedOrigins?: readonly E2eAllowedOrigin[];
	stateFile?: string;
	onFaultsUpdate?: (config: FaultOriginConfig) => void;
}
