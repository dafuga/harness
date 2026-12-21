import { z } from 'zod';
import type { PartDesignMatchSummary } from '../explorer/readPartBuilt.types';

const roundSchema = z.object({
	round: z.number().int().positive(),
	matchPercent: z.number().min(0).max(100),
	elapsedMs: z.number().min(0),
	targetPercent: z.number().min(1).max(100),
	targetMet: z.boolean(),
	model: z.string().nullable().optional(),
	summary: z.string().nullable().optional(),
	crops: z
		.array(z.object({ toleranceApproved: z.boolean(), differences: z.array(z.unknown()) }))
		.optional()
});

const partReportSchema = z.object({
	part: z.string().min(1),
	model: z.string().nullable().optional(),
	targetPercent: z.number().min(1).max(100),
	maxRounds: z.number().int().positive(),
	status: z.enum(['matched', 'max-rounds-reached', 'error']),
	finalMatchPercent: z.number().min(0).max(100),
	totalElapsedMs: z.number().min(0),
	recordedAt: z.string(),
	needsReview: z.boolean().optional(),
	reviewSummary: z.string().nullable().optional(),
	manualLandCommand: z.string().nullable().optional(),
	buildId: z.string().min(1).optional(),
	planTitle: z.string().nullable().optional(),
	rounds: z.array(roundSchema).min(1)
});

export const designReportIndexSchema = z.object({
	schemaVersion: z.literal(1),
	parts: z.record(z.string(), partReportSchema)
});

/** @pure Unapproved differences of the last round; undefined when it recorded no screenshots. */
function openDifferences(rounds: z.infer<typeof roundSchema>[]): number | undefined {
	const crops = rounds.at(-1)?.crops;
	return crops
		?.filter((crop) => !crop.toleranceApproved)
		.reduce((total, crop) => total + crop.differences.length, 0);
}

/** @pure The summary the Hub shows for one stored part report. */
export function toDesignReportSummary(
	raw: z.infer<typeof partReportSchema>
): PartDesignMatchSummary {
	const differences = openDifferences(raw.rounds);
	return {
		...(raw.buildId ? { buildId: raw.buildId } : {}),
		...(raw.planTitle ? { planTitle: raw.planTitle } : {}),
		...(differences !== undefined ? { differences } : {}),
		part: raw.part,
		model: raw.model ?? null,
		targetPercent: raw.targetPercent,
		maxRounds: raw.maxRounds,
		status: raw.status,
		finalMatchPercent: raw.finalMatchPercent,
		totalElapsedMs: raw.totalElapsedMs,
		recordedAt: raw.recordedAt,
		...(raw.needsReview !== undefined ? { needsReview: raw.needsReview } : {}),
		...(raw.reviewSummary !== undefined ? { reviewSummary: raw.reviewSummary } : {}),
		...(raw.manualLandCommand !== undefined ? { manualLandCommand: raw.manualLandCommand } : {}),
		rounds: raw.rounds.map((r) => ({
			round: r.round,
			matchPercent: r.matchPercent,
			elapsedMs: r.elapsedMs,
			targetPercent: r.targetPercent,
			targetMet: r.targetMet,
			model: r.model ?? null,
			summary: r.summary ?? null
		}))
	};
}
