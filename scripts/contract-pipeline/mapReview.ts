// @harness-uid u_h2cj5iwl23
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { ModuleMap, PipelineRun } from './pipeline.types';

export const mapReviewSchema = z.strictObject({
	verdicts: z
		.array(
			z.strictObject({
				id: z.string().trim().min(1).max(150),
				verdict: z.enum(['APPROVE', 'CHANGES']),
				responsibility: z.string().trim().min(1).max(600).optional(),
				feedback: z.array(z.string().trim().min(1).max(500)).max(6)
			})
		)
		.min(1)
});

export type MapReview = z.infer<typeof mapReviewSchema>;

export function mapReviewPrompt(map: ModuleMap, files: Record<string, string[]>): string {
	return [
		'Review this module map before Sonnet writes one contract per module and Haiku builds a test per contract row.',
		'The map is small on purpose: judge only what it states. For each module check:',
		'1. The responsibility is one concrete, testable purpose that matches the owned files, with no vague verbs and no second purpose.',
		'2. No two modules claim the same purpose, and each dependency names an owner that is in the map or is clearly external.',
		'3. A module whose files only declare types says so (it is proven by compiling, not by running).',
		'4. A component whose purpose needs clicks, focus, bound values or async failure branches says the behaviour is shown in a browser.',
		'Return exactly one verdict per module id. APPROVE with feedback [] when the entry is ready.',
		'CHANGES needs short concrete feedback and a corrected responsibility sentence that replaces the old one.',
		'',
		'OWNED FILES:',
		JSON.stringify(files),
		'',
		'MODULE MAP:',
		JSON.stringify(map)
	].join('\n');
}

/** Corrected responsibilities replace the planner's; an unknown id or a missing sentence changes nothing. */
export function applyMapReview(map: ModuleMap, review: MapReview): ModuleMap {
	const fixes = new Map(
		review.verdicts
			.filter(({ verdict, responsibility }) => verdict === 'CHANGES' && responsibility)
			.map(({ id, responsibility }) => [id, responsibility!])
	);
	return {
		...map,
		modules: map.modules.map((unit) => ({
			...unit,
			responsibility: fixes.get(unit.id) ?? unit.responsibility
		}))
	};
}

/** Opus reads the map once before any contract is written. A failed review is recorded and the map stands. */
export async function reviewMap(run: PipelineRun, map: ModuleMap, out: string): Promise<ModuleMap> {
	const files = Object.fromEntries(
		run.scope.units.map(({ id }) => [id, Object.keys(run.scope.sources.get(id) ?? {})])
	);
	try {
		const review = await run.call(
			'map-review',
			mapReviewSchema,
			mapReviewPrompt(map, files),
			undefined,
			{ unitCount: map.modules.length }
		);
		await writeFile(join(out, 'opus-map-review.json'), JSON.stringify(review, null, '\t'));
		const changed = review.verdicts.filter(({ verdict }) => verdict === 'CHANGES').length;
		run.record({ event: 'map-reviewed', modules: review.verdicts.length, changed });
		return applyMapReview(map, review);
	} catch (error) {
		run.record({
			event: 'map-review-failed',
			reason: error instanceof Error ? error.message.slice(0, 300) : 'unknown'
		});
		return map;
	}
}
