import type { SharedCheckCache } from './checkCache';
import type { CheckAttempt, CheckFailure, CheckSnapshot } from './checkExecution.types';
import type {
	CheckObservation,
	CheckPlan,
	CheckRequest,
	CheckResult,
	SharedCheck
} from './sharedCheck.types';

export interface ReleaseStep {
	check: SharedCheck;
	/** False when this shard only repeats a build that another shard reports. */
	reported: boolean;
}

export interface ReleaseShard {
	name: string;
	steps: ReleaseStep[];
}

export interface ClaimLease {
	/** Renew the claim while the shard runs. Returns false if another computer took it. */
	renew: () => Promise<boolean>;
	/** Mark the part finished so no other computer reruns it. */
	finish: () => Promise<void>;
	renewMs?: number;
}

export interface ClaimStatus {
	/** Names of parts that some computer actively owns or has finished. */
	taken: Set<string>;
	/** Names of parts already finished by some computer. */
	done: Set<string>;
}

export interface ClaimOptions {
	leaseMs?: number;
	renewMs?: number;
	pollMs?: number;
	now?: () => number;
}

export interface ReleaseClaims {
	/** Names of parts that some computer already runs. */
	taken: () => Set<string> | Promise<Set<string>>;
	/** Active and finished part sets, allowing expired claims to be reclaimed automatically. */
	status?: () => ClaimStatus | Promise<ClaimStatus>;
	/** Win one part, or atomically take over an expired claim. */
	claim: (part: string) => boolean | ClaimLease | Promise<boolean | ClaimLease>;
	/** Whether this computer can start one more part next to the ones it runs. */
	room: (running: number) => Promise<boolean>;
	pollMs?: number;
}

export interface Piece {
	status: 'passed' | 'failed' | 'blocked';
	shard: string;
	detail?: string;
	failure?: CheckFailure;
	attempt?: CheckAttempt;
	startedAt?: number;
}

export interface ReleaseRun {
	plan: CheckPlan;
	satisfied: ReadonlyMap<string, CheckObservation>;
	signal: AbortSignal;
	cache: Pick<SharedCheckCache, 'save'>;
	observed: CheckObservation[];
	/** Open a prepared, isolated checkout for one shard and close it when the shard ends. */
	open: (checks: SharedCheck[], run: (snapshot: CheckSnapshot) => Promise<void>) => Promise<void>;
	/** Set when other computers share this release: start shards as this computer wins them. */
	claims?: ReleaseClaims;
	prerequisite?: (snapshot: CheckSnapshot, check: SharedCheck) => Promise<CheckAttempt>;
	invoke?: (snapshot: CheckSnapshot, check: SharedCheck) => Promise<CheckAttempt>;
}

/** The other computer that shares releases with this one. */
export interface ReleasePeer {
	node: string;
	command: string[];
}

export interface HostResult {
	host: string;
	result: CheckResult;
}

export interface ShareInput {
	peer: ReleasePeer;
	request: CheckRequest;
	signal: AbortSignal;
	/** Queue the shared check on this computer. A number means its client stopped early. */
	local: (share: string) => Promise<CheckResult | number>;
	/** Re-run missing parts on this computer when the peer drops out. */
	recover?: (parts: string[]) => Promise<CheckResult | number>;
	/** Override peer dispatch in tests. */
	runPeer?: (peer: ReleasePeer, args: string[], signal: AbortSignal) => Promise<HostResult>;
	/** Override local browser capability in tests. */
	localAllowsBrowser?: boolean;
}

export interface Renewal {
	ref: string;
	expected: string;
	message: string;
	oid: string;
}
