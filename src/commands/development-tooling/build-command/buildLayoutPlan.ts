// @harness-uid u_kw7hf3onif
import { z } from 'zod';
import type { PartExisting, PlanLayout, PlanReuse } from './buildLayout.types';
import type { BuildPart, BuildPartKind, PlanPart } from './buildTask.types';

/**
 * The one reader of what a plan says of layout parts and of reuse. ASSUMED shape, to be aligned
 * with the plan side (peer item bwstjg): a plan part carries `kind: 'layout'` when it is a
 * shared layout part, and `reuse: { unit, source, unchanged }` when its crop is mapped to an
 * existing component. To rename a field or the word, change `planLayoutFields`, `layoutWord`
 * and the two readers below; `PlanLayout` and `PlanReuse` in `buildLayout.types.ts` follow.
 */
export const layoutWord = 'layout';

/** The fields a published plan's part is parsed with, beside those the plan always had. */
export const planLayoutFields = {
	kind: z.string().optional(),
	reuse: z
		.object({ unit: z.string().min(1), source: z.string().min(1), unchanged: z.boolean() })
		.nullish()
};

/** Pure: the plan calls the part a shared layout part. */
export const isLayoutPart = (part: PlanLayout) => part.kind === layoutWord;

/** Pure: the existing component the plan maps the part's crop to, when it names one. */
export const planReuse = (part: PlanLayout): PlanReuse | undefined => part.reuse ?? undefined;

/**
 * The folder of a project's shared layout components. The taxonomy in `harness.groups.json` has
 * no group for an app's shell; until one is decided they stand in the closest existing shared
 * folder, where the Hub's own frame (HubFrame.svelte) already is.
 */
export const layoutFolder = 'shared-primitives';

/** Pure: the build kind of a plan part listed as shared or as a section. */
export const sharedKind = (part: PlanLayout, listed: BuildPartKind): BuildPartKind =>
	isLayoutPart(part) ? 'layout' : listed;

/**
 * Pure: a part the build does not build. A part with a reuse record stands where the existing
 * component is and takes its unit; a layout part whose file is already in the tree, built for an
 * earlier page, is that component. Either is judged against its crop as it is. Any other part is
 * returned unchanged.
 */
export function existingPart(part: BuildPart, plan: PlanPart, exists: boolean): BuildPart {
	const reuse = planReuse(plan);
	const found: PartExisting | undefined =
		part.kind === 'layout' && exists ? { unchanged: true } : undefined;
	const existing = reuse ? { unit: reuse.unit, unchanged: reuse.unchanged } : found;
	if (!existing) return part;
	const where = reuse ? { target: reuse.source, module: reuse.unit } : {};
	return { ...part, ...where, existing, reused: false };
}
