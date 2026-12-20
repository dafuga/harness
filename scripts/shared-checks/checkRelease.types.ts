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

export interface ReleaseClaims {
	/** Names of parts that some computer already runs. */
	taken: () => Set<string>;
	/** Win one part. Only one computer can create its ref. */
	claim: (part: string) => boolean | Promise<boolean>;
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
	/** Queue the shared release on this computer. A number means its client stopped early. */
	local: (share: string) => Promise<CheckResult | number>;
}
