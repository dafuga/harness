// @harness-uid u_sbz3zzk4fx
import type {
	FactoryRunOptions,
	FactoryRunReceipt
} from '../../src/commands/development-tooling/factory-command/factoryRun.types';

export type GateMode = 'mock' | 'live';

export interface TestFactoryPlanOptions {
	includeLive?: boolean;
	maxModel?: string;
	budgetUsd?: number;
}

export interface TestFactoryGateOptions {
	root: string;
	factories: readonly string[];
	modes: readonly GateMode[];
	maxModel?: string;
	budgetUsd?: number;
	runFactoryFn?: (name: string, options: FactoryRunOptions) => Promise<FactoryRunReceipt>;
}

export interface TestFactoryGateEntry {
	factory: string;
	mode: GateMode;
	passed: boolean;
	costUsd: number;
	paidCalls: number;
	stoppedAt?: string;
	error?: string;
}

export interface TestFactoryGateSummary {
	passed: boolean;
	factories: string[];
	modes: GateMode[];
	maxModel: string;
	budgetUsd: number;
	results: TestFactoryGateEntry[];
}
