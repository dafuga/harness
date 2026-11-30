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
export type Stage = 'plan' | 'shape' | 'write' | 'arbitrate' | 'spot-check' | 'build';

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
	verificationFiles?: Record<string, string[]>;
	out: string;
	signal: AbortSignal;
}

export interface ModelRequest {
	stage: Stage;
	unit?: string;
	prompt: string;
	schema: z.ZodType;
	budget: number;
	signal: AbortSignal;
}

export interface ModelResult {
	data: unknown;
	model: string;
	costUsd: number;
	usage?: {
		input_tokens: number;
		output_tokens: number;
		cache_creation_input_tokens?: number;
		cache_read_input_tokens?: number;
	};
}

export interface PipelineAdapters {
	model(request: ModelRequest): Promise<ModelResult>;
	peer(item: string, message: string, signal: AbortSignal): Promise<void>;
	report(line: string): void;
	locked?: (task: ModuleTaskInput) => void;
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

export interface PipelineRun {
	scope: PipelineScope;
	out: string;
	parallel: number;
	call: <T>(
		stage: Stage,
		schema: z.ZodType<T>,
		prompt: string,
		unit?: string,
		unitCount?: number
	) => Promise<T>;
	peer: (from: string, to: string, boundary: string, message: string) => Promise<void>;
	record: (event: object) => void;
	lock?: (unit: PlannedModule, draft: Draft) => void;
	schedule: ReturnType<typeof pipelinePool>;
}

export interface WriterWork {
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
}

export type CompactPool = (task: ModuleTask) => Promise<string>;

export interface StreamingBuild {
	locked(task: ModuleTaskInput): void;
	finish(): Promise<void>;
}
