import { z } from 'zod';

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

export type PartBuildState = z.infer<typeof partBuildStateSchema>;
export type PartBuiltEntry = z.infer<typeof partBuiltEntrySchema>;
export type ProjectBuiltResponse = z.infer<typeof projectBuiltResponseSchema>;

export interface BuildStatusInputPart {
	id: string;
	kind: 'page' | 'component' | 'factory';
	group: string;
	built: boolean;
	building?: boolean;
	usedBy: readonly string[];
	matchPercent?: number | null;
}

export interface PartBuildDisplay {
	label: string;
	tone: 'ok' | 'warn' | 'info' | 'muted';
	comparisonText: string;
	offerCompare: boolean;
	connectionNote: string | null;
}

export interface ProjectBuildSummary {
	label: string;
	percentBuilt: number;
	builtParts: number;
	totalParts: number;
	connectedParts: number;
	notConnectedParts: number;
	matchPercent: number | null;
	comparisonText: string;
	offerCompare: boolean;
}
