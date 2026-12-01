// @harness-uid u_h2cj5iwl23
import type { z } from 'zod';
import type { pipelinePool } from './pipelinePool';
import type { ContractEntry } from '../../src/commands/development-tooling/contracts-command/contracts.types';
import type {
	ModuleTask,
	ModuleTaskInput,
	TaskFeature
} from '../../src/repositories/agents-providers/ModuleTaskRepository.types';
import type {
	arbitrationSchema,
	changeRequestSchema,
	contractDraftSchema,
	moduleMapSchema,
	ownerShapesSchema
} from './pipelineSchemas';

export type ModuleMap = z.infer<typeof moduleMapSchema>;
export type PlannedModule = ModuleMap['modules'][number];
export type Boundary = PlannedModule['dependencies'][number];
export type Draft = z.infer<typeof contractDraftSchema>;
export type WriterEffort = 'low' | 'medium';

export type Stage =
	| 'plan'
	| 'shape'
	| 'write'
	| 'arbitrate'
	| 'self-review'
	| 'opus-review'
	| 'sonnet-revision'
	| 'audit'
	| 'build'
	| 'build-sonnet';

export interface PipelineScope {
	revision: string;
	units: ContractEntry[];
	externals: Array<Pick<ContractEntry, 'id' | 'responsibility'> & { symbols: string[] }>;
	sources: Map<string, Record<string, string>>;
	fromScratch?: boolean;
}

export interface PipelineOptions {
	item: string;
	feature: TaskFeature;
	parallel: number;
	budget: number;
	writerEffort?: WriterEffort;
	compareWriterEffort?: boolean;
	writerPriority?: Record<string, number>;
	verificationFiles?: Record<string, string[]>;
	verificationCommand?: string[];
	out: string;
	signal: AbortSignal;
}

export interface ModelRequest {
	stage: Stage;
	unit?: string;
	prompt: string;
	schema: z.ZodType;
	sharedPromptFile?: string;
	readOnlyDir?: string;
	effort?: WriterEffort;
	resume?: string;
	onOutput?: () => void;
	budget: number;
	signal: AbortSignal;
}

export interface ModelResult {
	data: unknown;
	model: string;
	costUsd: number;
	sessionId?: string;
	usage?: {
		input_tokens: number;
		output_tokens: number;
		cache_creation_input_tokens?: number;
		cache_read_input_tokens?: number;
		cache_creation?: { ephemeral_5m_input_tokens?: number; ephemeral_1h_input_tokens?: number };
	};
}

export interface PipelineAdapters {
	model(request: ModelRequest): Promise<ModelResult>;
	peer(item: string, message: string, signal: AbortSignal): Promise<void>;
	report(line: string): void;
	locked?: (task: ModuleTaskInput, review?: ContractCheckReview) => void;
}

export type Shape = z.infer<typeof ownerShapesSchema>['shapes'][number];
export type Connection = Draft['uses'][number];
export type PublishedShapes = Map<string, Shape[]>;
export type ChangeRequest = z.infer<typeof changeRequestSchema> & { consumer: string };
export type Decision = z.infer<typeof arbitrationSchema>['decisions'][number];

export interface IncomingBoundary extends Boundary {
	consumer: string;
}

export interface OwnerWork {
	id: string;
	incoming: IncomingBoundary[];
	approved: ChangeRequest[];
	previous: Shape[];
}

export type ContractCheckReview = (diagnostic: string) => Promise<ModuleTaskInput | undefined>;

export interface PipelineRun {
	scope: PipelineScope;
	setSharedPrompt(file: string): void;
	writerEffort(index: number): WriterEffort;
	writerPriority(unit: string): number;
	out: string;
	parallel: number;
	call: <T>(
		stage: Stage,
		schema: z.ZodType<T>,
		prompt: string,
		unit?: string,
		call?: ModelCallOptions
	) => Promise<T>;
	peer: (from: string, to: string, boundary: string, message: string) => Promise<void>;
	record: (event: object) => void;
	lock?: (
		unit: PlannedModule,
		draft: Draft,
		review?: (diagnostic: string) => Promise<Draft | undefined>
	) => void;
	assertionUnits?: Set<string>;
	reviewSessions?: Map<string, string>;
	reviewTurns?: Map<string, Promise<unknown>>;
	schedule: ReturnType<typeof pipelinePool>;
}

export interface WriterWork {
	sourceBindings?: NonNullable<Draft['sourceBindings']>;
	behaviorCues?: Partial<Record<keyof NonNullable<Draft['behavior']>, string>>;
	effort?: WriterEffort;
	unit: PlannedModule;
	provides: Shape[];
	uses: Connection[];
	decisions: Decision[];
	canRequestChanges: boolean;
}

export interface DraftPhase {
	modules: PlannedModule[];
	shapes: PublishedShapes;
	decisions?: Decision[];
}

export interface CompactBuildOptions {
	root: string;
	out: string;
	item: string;
	parallel: number;
	signal: AbortSignal;
	fallbackSonnet?: boolean;
	fastReplay?: boolean;
}

export type CompactPool = ((task: ModuleTask, diagnostic?: string) => Promise<string>) & {
	close(): Promise<void>;
};

export interface StreamingBuild {
	locked(task: ModuleTaskInput, review?: ContractCheckReview): void;
	finish(): Promise<void>;
}

export interface PipelineCostEvent {
	event: string;
	stage?: Stage;
	buildModel?: string;
	costUsd?: number;
	durationMs?: number;
}

export interface PipelineStageCost {
	calls: number;
	metered: number;
	costUsd: number;
}

export interface ModelCallOptions {
	unitCount?: number;
	effort?: WriterEffort;
	resume?: string;
	onSession?: (sessionId: string | undefined) => void;
}

export interface PipelineModelContext {
	options: PipelineOptions;
	io: PipelineAdapters;
	record: PipelineRun['record'];
	prefix(): string | undefined;
	cache: Map<string, Promise<void>>;
}

export interface BenchmarkAuditEvidence {
	id: string;
	contract: unknown;
	checkpoint?: string;
	buildStatus: string;
	checks: { paths: string[]; combined: (string | undefined)[] };
}

export interface BenchmarkAuditResult {
	reviews: Array<{
		id: string;
		contract: 'pass' | 'fail' | 'missing';
		build: 'pass' | 'fail' | 'missing';
		findings: string[];
	}>;
	costUsd: number;
	receipts: Array<{ usage: ModelResult['usage']; costUsd: number }>;
	errors: Array<{ units: string[]; error: string }>;
}

export interface BenchmarkAuditReport extends BenchmarkAuditResult {
	startedAt: string;
	durationMs: number;
	requested: number;
	costPerModuleUsd: number;
	unmeteredCalls?: number;
}
