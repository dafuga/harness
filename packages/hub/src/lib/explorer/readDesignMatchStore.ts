import { existsSync, lstatSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { z } from 'zod';
import type { PartDesignMatchSummary } from './readPartBuilt.types';

const MAX_STORE_BYTES = 512_000;

const roundSchema = z.object({
	round: z.number().int().positive(),
	matchPercent: z.number().min(0).max(100),
	elapsedMs: z.number().min(0),
	targetPercent: z.number().min(1).max(100),
	targetMet: z.boolean(),
	model: z.string().nullable().optional(),
	summary: z.string().nullable().optional()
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
	rounds: z.array(roundSchema).min(1)
});

const indexSchema = z.object({
	schemaVersion: z.literal(1),
	parts: z.record(z.string(), partReportSchema)
});

function toSummary(raw: z.infer<typeof partReportSchema>): PartDesignMatchSummary {
	return {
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

/** Reads persisted per-part build design-match round summaries from `.cache/harness/design-match/index.json`. */
export function readDesignMatchReports(root?: string): Map<string, PartDesignMatchSummary> {
	const out = new Map<string, PartDesignMatchSummary>();
	if (!root) return out;
	const indexPath = join(root, '.cache', 'harness', 'design-match', 'index.json');
	if (!existsSync(indexPath)) return out;
	try {
		const stat = lstatSync(indexPath);
		if (!stat.isFile() || stat.size > MAX_STORE_BYTES) return out;
		const parsed = indexSchema.safeParse(JSON.parse(readFileSync(indexPath, 'utf8')));
		if (!parsed.success) return out;
		for (const [part, report] of Object.entries(parsed.data.parts)) {
			out.set(part, toSummary(report));
		}
	} catch {
		return out;
	}
	return out;
}

export function resolveDesignMatchMap(
	root?: string,
	reports?: ReadonlyMap<string, PartDesignMatchSummary> | readonly PartDesignMatchSummary[]
): Map<string, PartDesignMatchSummary> {
	if (!reports) return readDesignMatchReports(root);
	if (Array.isArray(reports)) return new Map(reports.map((r) => [r.part, r]));
	return new Map(reports as ReadonlyMap<string, PartDesignMatchSummary>);
}
