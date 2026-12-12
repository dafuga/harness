// @harness-uid u_3dg2yxddyj
import type {
	FactoryContext,
	FactoryPermission,
	FactoryPermissionLimits,
	FactorySpec
} from '../../validators/factory-spec/FactorySpec.types';
import type { FactoryClock } from './FactoryLineRunner.types';
import type { FactorySpendLedger } from './FactorySpendLedger';

export interface FactoryActionRequest {
	action: string;
	target: string;
	/** Only an AI step may name a tool, and only from its design's code step list. */
	tool?: string;
	input?: unknown;
}

export interface FactoryActions {
	request(request: FactoryActionRequest): Promise<unknown>;
}

/** Host-owned binding. Its implementation must honor the fixed target and price. */
export interface FactoryActionAdapter {
	action: string;
	target: string;
	scope: string;
	costUsd: number;
	readOnly?: boolean;
	execute(input: unknown, signal: AbortSignal): Promise<unknown>;
}

export interface FactoryGrantQuery extends Pick<FactoryContext, 'app' | 'environment' | 'actsFor'> {
	factory: string;
	action: string;
	scope: string;
	target: string;
}

export interface FactoryGrant extends FactoryGrantQuery {
	id: string;
	limits: FactoryPermissionLimits;
}

export interface FactoryGrantStore {
	/** Look up current consent on every request. Return undefined when absent or revoked. */
	read(query: FactoryGrantQuery): Promise<FactoryGrant | undefined>;
}

export interface FactoryLimitUse extends FactoryGrantQuery {
	runId: string;
	time: number;
	costUsd: number;
	limits: FactoryPermissionLimits;
}

export interface FactoryLimitCounter {
	/** Check and charge all bounds in one transaction. Return a refusal reason or null on success. */
	consume(use: FactoryLimitUse): Promise<string | null>;
}

export interface FactoryActionAudit {
	time: number;
	factory: string;
	runId: string;
	step: string;
	tool?: string;
	environment: FactoryContext['environment'];
	action: string;
	target: string;
	grant: string | null;
	result: 'allowed' | 'refused';
	reason: string;
	costUsd: number;
	mock: boolean;
}

export interface FactoryPermissionOptions {
	grants: FactoryGrantStore;
	counter: FactoryLimitCounter;
	adapters: readonly FactoryActionAdapter[];
	audit(entry: FactoryActionAudit): void | Promise<void>;
}

export interface FactoryPermissionRun {
	runId: string;
	spec: FactorySpec;
	clock: FactoryClock;
	ledger: FactorySpendLedger;
	permissions?: FactoryPermissionOptions;
	actionAudit: FactoryActionAudit[];
}

export interface FactoryActionPlan {
	permission: FactoryPermission;
	adapter: FactoryActionAdapter;
	query: FactoryGrantQuery;
}
