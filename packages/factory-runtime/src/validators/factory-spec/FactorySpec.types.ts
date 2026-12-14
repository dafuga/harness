// @harness-uid u_d3qxdhzvh2
import type { FactoryCallFactoryConfig } from './FactoryCallFactory.types';
export type { FactoryCallFactoryConfig, FactoryCallFactoryMode } from './FactoryCallFactory.types';
export type FactoryEnvironment = 'mock' | 'test' | 'live';
export type FactoryBudgetCapPolicy = 'stop' | 'flag' | 'skip';
export type FactoryStepKind = 'code' | 'ai' | 'call-factory';
export type FactoryAiEffort = 'low' | 'medium' | 'high' | 'max';
export type FactoryModelRoute = 'fixed' | 'table' | 'tracker-pick';
export type FactoryFanOutMode = 'static' | 'runtime';
export type FactoryPlacementMode = 'native' | 'docker' | 'durable-object';
export type FactoryMockMode = 'fixture' | 'scripted-replay' | 'noop' | 'local-fake';
export type FactoryValidationMode = 'schema' | 'code' | 'shape';
export type FactoryDataPersistence = 'memory' | 'database' | 'git' | 'external';
export type FactoryPlacement = 'client' | 'server' | `host:${string}`;
export type FactoryFailurePolicy = 'stop' | 'continue' | `retry:${number}`;

export interface FactoryContext {
	app: string;
	environment: FactoryEnvironment;
	actsFor: string;
	readableData: string[];
}
export interface FactoryBudget {
	maxRunUsd: number;
	reserveBeforeCallUsd: number;
	onCap?: FactoryBudgetCapPolicy;
}
export interface FactoryPermissionLimits {
	maxPerRun?: number;
	maxPerHour?: number;
	maxPerDay?: number;
	maxSpendUsd?: number;
	readOnly?: boolean;
}
export interface FactoryPermission {
	action: string;
	scope: string;
	limits: FactoryPermissionLimits;
}
export interface FactoryParallelGroup {
	id: string;
	fanOut: FactoryFanOutMode;
	concurrencyLimit: number;
	joinStep: string;
}
export interface FactoryAiSpendCap {
	perRunUsd: number;
	perMinuteUsd: number;
}
export interface FactoryAiValidationCheck {
	name: string;
	mode: FactoryValidationMode;
	schema?: string;
}

export interface FactoryAiLadderRung {
	model: string;
	effort: FactoryAiEffort;
	maxBudgetUsd?: number;
}
export interface FactoryAiConfig {
	model: string;
	effort: FactoryAiEffort;
	modelRoute?: FactoryModelRoute;
	fallbackOrder: string[];
	modelLadder?: FactoryAiLadderRung[];
	promptFile: string;
	tools: string[];
	spendCap: FactoryAiSpendCap;
	timeoutMs: number;
	validationCheck: FactoryAiValidationCheck;
}
export type AiLadderSource = Partial<
	Pick<FactoryAiConfig, 'model' | 'effort' | 'fallbackOrder' | 'modelLadder'>
>;

export interface FactoryStepRetries {
	maxAttempts: number;
	backoffMs?: number;
	retryInfrastructure?: boolean;
}
export interface FactoryStepFixLoop {
	maxRounds: number;
	exitCheck: string;
}
export interface FactoryStepMock {
	mode: FactoryMockMode;
	fixture?: string;
	refusePaidCalls?: boolean;
}
export interface FactoryPlacementDetails {
	mode?: FactoryPlacementMode;
	resourceLease?: boolean;
	mockLocalFallback?: boolean;
}
export interface FactoryStepReceipt {
	recordCost?: boolean;
	recordInputsHash?: boolean;
	resumable?: boolean;
}

export interface FactoryStepBase {
	id: string;
	summary: string;
	inputs: string[];
	outputs: string[];
	after?: string[];
	parallelGroup?: string;
	join?: string[];
	placement: FactoryPlacement;
	placementDetails?: FactoryPlacementDetails;
	outsideActions?: string[];
	retries?: FactoryStepRetries;
	fixLoop?: FactoryStepFixLoop;
	failurePolicy?: FactoryFailurePolicy;
	mock: FactoryStepMock;
	receipt?: FactoryStepReceipt;
}

export interface FactoryCodeStep extends FactoryStepBase {
	kind: 'code';
	ai?: undefined;
}
export interface FactoryAiStep extends FactoryStepBase {
	kind: 'ai';
	ai: FactoryAiConfig;
}
export interface FactoryCallFactoryStep extends FactoryStepBase {
	kind: 'call-factory';
	callFactory: FactoryCallFactoryConfig;
	ai?: undefined;
}
export type FactoryStep = FactoryCodeStep | FactoryAiStep | FactoryCallFactoryStep;

export interface FactoryFieldSpec {
	name: string;
	type: string;
	description: string;
}
export interface FactoryErrorSpec {
	code: string;
	when: string;
}
export interface FactoryInterfaceSection {
	inputs: FactoryFieldSpec[];
	outputs: FactoryFieldSpec[];
	errors: FactoryErrorSpec[];
}
export interface FactoryStateSpec {
	id: string;
	description: string;
}
export interface FactoryTransitionSpec {
	from: string;
	to: string;
	on: string;
}
export interface FactoryStatesSection {
	initial: string;
	terminal: string[];
	nodes: FactoryStateSpec[];
	transitions: FactoryTransitionSpec[];
}
export interface FactoryFlowSpec {
	name: string;
	steps: string[];
	description: string;
}
export interface FactoryFailureSpec {
	action: string;
	failure: string;
	handling: string;
}
export interface FactoryDataSpec {
	name: string;
	owner: string;
	fields: string[];
	persistence: FactoryDataPersistence;
}

export interface FactorySpec {
	schemaVersion: 1;
	name: string;
	summary: string;
	context: FactoryContext;
	budget: FactoryBudget;
	permissions: FactoryPermission[];
	parallelGroups?: FactoryParallelGroup[];
	steps: FactoryStep[];
	interface: FactoryInterfaceSection;
	states: FactoryStatesSection;
	flows: FactoryFlowSpec[];
	failures: FactoryFailureSpec[];
	data: FactoryDataSpec[];
}

export type FactorySpecInput = FactorySpec | Record<string, unknown>;

export interface FactoryValidationIssue {
	rule: string;
	path: string;
	message: string;
}

export interface FactoryValidationResult {
	valid: boolean;
	errors: string[];
	issues: FactoryValidationIssue[];
	spec?: FactorySpec;
}

export interface SemanticCheckContext {
	stepById: Map<string, FactoryStep>;
	groupIds: Set<string>;
	permittedActions: Set<string>;
	maxRunUsd: number;
	issues: FactoryValidationIssue[];
}
