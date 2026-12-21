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
	readonly project: string;
	readonly commit: string | null;
	readonly branch: string | null;
	readonly progress: BuildProgressData;
	readonly parts: readonly BuildBadgeData[];
	readonly connectedParts: number;
	readonly notConnectedParts: number;
}
