// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import { z } from 'zod';
import type { DroppedPart, LayoutGeometry } from './buildLayout.types';
import { droppedRole, withSlots } from './buildLayoutSlot';
import type { BuildPart, PlanPart, PublishedPlan } from './buildTask.types';

/**
 * The one reader of what a plan says of shared layout parts: the rows of its `result.layout`
 * (plan side: peer item bwstjg, PR #829). Each row names the layout component every page shares
 * (`id`), what to do with it (`decision`: reuse, adapt or new), where an existing one is
 * (`source`, or `designMatch` as `Page/Id` for one an earlier page's plan has), and whether it
 * is only drawn behind this page (`backdrop`).
 */
export const layoutWord = 'layout';

const gone = (value: string | null | undefined) => value ?? undefined;

const box = { x: z.number(), y: z.number(), width: z.number(), height: z.number() };

/** One row of a plan run's `result.layout`, as the plan publishes it. */
export const layoutPlanPart = z.object({
	id: z.string().min(1),
	layoutRole: z.string(),
	kind: z.literal(layoutWord),
	name: z.string().min(1),
	description: z.string(),
	usedBy: z.array(z.string()),
	decision: z.string(),
	designMatch: z.string().nullish().transform(gone),
	source: z.string().nullish().transform(gone),
	elementId: z.string().optional(),
	backdrop: z.boolean().optional(),
	image: z.string().nullish(),
	slot: z
		.object({ name: z.string(), ...box })
		.nullable()
		.optional(),
	viewport: z.object({ width: z.number(), height: z.number() }).optional(),
	rect: z.object(box).optional(),
	artboard: z.string().optional(),
	artboardIndex: z.number().optional()
});

/**
 * The folder of a project's shared layout components. The taxonomy in `harness.groups.json` has
 * no group for an app's shell; until one is decided they stand in the closest existing shared
 * folder, where the Hub's own frame (HubFrame.svelte) already is. A layout part's file is named
 * by its id, so every page's plan reaches the same one.
 */
export const layoutFolder = 'shared-primitives';

/** Pure: the plan calls the part a shared layout part. */
export const isLayoutPart = (part: Pick<PlanPart, 'kind'>) => part.kind === layoutWord;

/**
 * Pure: the plan with its layout rows among its shared parts, first, so every reader of the
 * plan's parts (order, rows, crops, briefs, the sheet) meets them as parts of the layout kind,
 * each with its content slot: the plan's, or the one `geometry` gives. A top bar is no part: it
 * is kept aside as dropped and no part is used by it. A part drawn behind this page only is no
 * child of the page: nothing here uses it. A plan without layout rows, or one already read, is
 * returned as it is.
 */
export function withLayoutParts(plan: PublishedPlan, geometry?: LayoutGeometry): PublishedPlan {
	if (!plan.layout?.length) return plan;
	const dropped = plan.layout.filter((row) => row.layoutRole === droppedRole);
	const gone = new Set(dropped.map((row) => row.name));
	const kept = plan.layout.filter((row) => !gone.has(row.name));
	const parts = withSlots(kept, geometry).map(
		(row): PlanPart => ({ ...row, kind: layoutWord, usedBy: row.backdrop ? [] : row.usedBy })
	);
	const left = (part: PlanPart): PlanPart =>
		part.usedBy.some((name) => gone.has(name))
			? { ...part, usedBy: part.usedBy.filter((name) => !gone.has(name)) }
			: part;
	const rest = { main: plan.main.map(left), shared: [...parts, ...plan.shared.map(left)] };
	return { ...plan, layout: undefined, ...(dropped.length ? { dropped } : {}), ...rest };
}

/** Pure: the dropped layout rows as a build says them once, with where each would have stood. */
export const droppedParts = (plan: PublishedPlan, folder: string): DroppedPart[] =>
	(plan.dropped ?? []).map((row) => ({
		part: row.name,
		reason: `${row.name} dropped by decision`,
		target: row.source ?? posix.join(folder, `${row.id ?? row.name}.svelte`)
	}));

/**
 * Pure: the plan as the judge fixes rows from it: with its layout parts, less those drawn
 * behind this page only. Their crop shows them under the page's scrim, so they are judged
 * where a page draws them as its own.
 */
export function judgedPlan(plan: PublishedPlan): PublishedPlan {
	const read = withLayoutParts(plan);
	return { ...read, shared: read.shared.filter((part) => !part.backdrop) };
}

const first = (row: PlanPart, target: string) => {
	const [page] = (row.designMatch ?? '').split('/');
	const whose = page ? `of ${page} (${row.designMatch})` : 'an earlier page built';
	const cure = page
		? `build ${page} layout first (harness build page ${page})`
		: 'build the page that shows it first, or plan this page again (harness plan page)';
	return `The plan uses the shared ${row.name} layout ${whose}, but ${target} is not in this checkout: ${cure}. This build makes no second copy of it.`;
};

const adapts = (row: PlanPart, target: string) =>
	`The plan adapts the shared ${row.name} layout at ${target}; a layout every page uses changes only with a change plan of its own. Plan it as reuse or new (harness plan page).`;

/** Where a layout part is: the plan's `source`, or under the id an earlier page's plan gave it. */
function layoutTarget(part: BuildPart, row: PlanPart): string {
	const match = row.designMatch?.split('/').at(-1);
	const named = match ? posix.join(posix.dirname(part.target), `${match}.svelte`) : part.target;
	return row.source ?? named;
}

/**
 * Pure: what the build does with a layout part. One that is already in the tree (at the plan's
 * `source`, or under its id where an earlier page's build put it) is never built again: it is
 * judged against this page's crop as it is and, where it differs, extended for this page by an
 * additive edit (`settleExisting`); drawn behind this page only, it is taken as it is. One
 * the plan reuses that is not there stops as a contract defect naming the page to build first;
 * so does one drawn only behind this page, and one the plan adapts: a shared layout changes
 * with a change plan of its own. Only a new one that is nowhere is built. Other parts are
 * returned unchanged.
 */
export function layoutPart(
	part: BuildPart,
	row: PlanPart,
	exists: (path: string) => boolean
): BuildPart {
	if (part.kind !== 'layout') return part;
	const placed = { ...part, target: layoutTarget(part, row), reused: false };
	if (row.decision === 'adapt') return { ...placed, refusal: adapts(row, placed.target) };
	if (exists(placed.target)) {
		const existing = row.designMatch ? { match: row.designMatch } : {};
		return row.backdrop ? { ...placed, reused: true } : { ...placed, existing };
	}
	const waits = row.decision === 'reuse' || row.backdrop;
	return waits ? { ...placed, refusal: first(row, placed.target) } : part;
}
