import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Socket } from 'node:net';
import type {
	E2eAllowedOrigin,
	E2eProfileName,
	E2eTargetName
} from '../../validators/verification-evidence/E2eConfig.types';
import type {
	FaultOriginConfig,
	JsonTransformRule,
	MissingFileRule,
	NetworkGateStats,
	NetworkProfileSpec,
	NetworkShapeRule
} from './networkProfiles.types';
import type { SharedBandwidthLimiter } from './SharedBandwidthLimiter';

export interface ParsedGateState {
	offline: boolean;
	profile?: E2eProfileName;
	seed?: number;
}

export interface GateState {
	profile: NetworkProfileSpec;
	seed: number;
	random: () => number;
	offlineOverride: boolean | null;
	startedAtMs: number;
	rules: NetworkShapeRule[];
	stats: NetworkGateStats;
}

export interface ShapingContext {
	profile: NetworkProfileSpec;
	random: () => number;
	downLimiter: SharedBandwidthLimiter;
	upLimiter: SharedBandwidthLimiter;
	stats: NetworkGateStats;
}

export interface StreamShapeDecision {
	delayMs: number;
	dropAfterBytes: number | null;
	hang: boolean;
}

export interface PipeOptions {
	source: Socket;
	target: Socket;
	limiter: SharedBandwidthLimiter;
	direction: 'up' | 'down';
	dropAfterBytes: number | null;
	stats: NetworkGateStats;
}

export interface GateRequestEnv {
	allowedOrigins: readonly E2eAllowedOrigin[];
	isOffline(): boolean;
	getContext(): ShapingContext;
	getRules(): readonly NetworkShapeRule[];
	trackSocket(socket: Socket): void;
}

export interface GateControlTarget {
	getStats(): NetworkGateStats;
	resetStats(): void;
	setProfile(name: E2eProfileName, seed?: number): void;
	setOffline(offline: boolean): void;
	setRules(rules: NetworkShapeRule[]): void;
	setFaults(config: FaultOriginConfig): void;
}

export interface E2eFaultOriginOptions {
	upstreamUrl: string;
	targetName?: E2eTargetName;
	host?: string;
	port?: number;
	logFile?: string;
	initialFaults?: FaultOriginConfig;
}

export interface MissingRuleState extends MissingFileRule {
	remaining: number | null;
}

export interface ForwardRequestOptions {
	req: IncomingMessage;
	res: ServerResponse;
	upstream: URL;
	transforms: readonly JsonTransformRule[];
	onDone: (status: number, injected: string | null) => void;
}
