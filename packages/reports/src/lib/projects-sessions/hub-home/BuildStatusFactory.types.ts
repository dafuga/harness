import type { toPartTests } from './TestFactory.breakdown';
import { z } from 'zod';
import type {
	BuildBadgeData,
	BuildLocation,
	BuildMissingPart,
	BuildProgressData,
	BuildStatusKind
} from '../../../components/projects-sessions/hub-home/commitBuild.types';

export type { BuildBadgeData, BuildLocation, BuildMissingPart, BuildProgressData, BuildStatusKind };

export const partBuildStateSchema = z.enum([
	'not-built',
	'building',
	'built-matching',
	'built-differs'
]);
export const comparisonStatusSchema = z.enum(['compared', 'not-compared']);
export const partBuildInfoSchema = z.object({
	version: z.string().nullable(),
	commit: z.string().nullable(),
	branch: z.string().nullable(),
	pr: z.number().int().positive().nullable(),
	recordedAt: z.string().nullable()
});
export const partBuiltChildSchema = z.object({
	id: z.string(),
	kind: z.enum(['page', 'component', 'factory']),
	status: partBuildStateSchema
});
export const partDesignMatchRoundSchema = z.object({
	round: z.number().int().positive(),
	matchPercent: z.number().min(0).max(100),
	elapsedMs: z.number().min(0),
	targetPercent: z.number().min(1).max(100),
	targetMet: z.boolean(),
	model: z.string().nullable().optional(),
	summary: z.string().nullable().optional()
});
export const partDesignMatchSummarySchema = z.object({
	part: z.string(),
	model: z.string().nullable().optional(),
	targetPercent: z.number().min(1).max(100),
	maxRounds: z.number().int().positive(),
	status: z.enum(['matched', 'max-rounds-reached', 'error']),
	finalMatchPercent: z.number().min(0).max(100),
	totalElapsedMs: z.number().min(0),
	recordedAt: z.string().nullable().optional(),
	needsReview: z.boolean().optional(),
	reviewSummary: z.string().nullable().optional(),
	manualLandCommand: z.string().nullable().optional(),
	/** Shared by the parts of one build; differences counts those nobody has approved. */
	buildId: z.string().optional(),
	planTitle: z.string().nullable().optional(),
	differences: z.number().int().nonnegative().optional(),
	rounds: z.array(partDesignMatchRoundSchema)
});
export const partBuiltEntrySchema = z.object({
	id: z.string(),
	kind: z.enum(['page', 'component', 'factory']),
	group: z.string(),
	status: partBuildStateSchema,
	connected: z.boolean(),
	connectionNote: z.string().nullable(),
	build: partBuildInfoSchema.nullable(),
	matchPercent: z.number().min(0).max(100).nullable(),
	comparisonStatus: comparisonStatusSchema,
	comparisonNote: z.string().nullable(),
	designMatch: partDesignMatchSummarySchema.nullable().optional(),
	/** The part's latest run record, shaped by toPartTests; absent when none was recorded. */
	testRun: z.unknown().optional(),
	percentBuilt: z.number().min(0).max(100).nullable(),
	builtParts: z.number().int().nonnegative().nullable(),
	totalParts: z.number().int().nonnegative().nullable(),
	stillToBuild: z.array(partBuiltChildSchema)
});
export const projectBuiltResponseSchema = z.object({
	project: z.string(),
	commit: z.string().nullable(),
	branch: z.string().nullable(),
	totalParts: z.number().int().nonnegative(),
	builtParts: z.number().int().nonnegative(),
	connectedParts: z.number().int().nonnegative(),
	notConnectedParts: z.number().int().nonnegative(),
	percentBuilt: z.number().min(0).max(100),
	matchPercent: z.number().min(0).max(100).nullable(),
	comparisonStatus: comparisonStatusSchema,
	comparisonNote: z.string().nullable(),
	parts: z.array(partBuiltEntrySchema)
});

export type PartBuiltWireEntry = z.infer<typeof partBuiltEntrySchema>;
export type ProjectBuiltWireResponse = z.infer<typeof projectBuiltResponseSchema>;

export interface BuildStatusInputPart {
	readonly id: string;
	readonly kind: 'page' | 'component' | 'factory';
	readonly group: string;
	readonly built: boolean;
	readonly building?: boolean;
	readonly usedBy: readonly string[];
	readonly matchPercent?: number | null;
}

export interface ProjectBuildView {
	/** Test card and breakdown per part id, for parts with a run record. */
	readonly partTests?: Readonly<Record<string, ReturnType<typeof toPartTests>>>;
	readonly project: string;
	readonly commit: string | null;
	readonly branch: string | null;
	readonly progress: BuildProgressData;
	readonly parts: readonly BuildBadgeData[];
	readonly connectedParts: number;
	readonly notConnectedParts: number;
}
