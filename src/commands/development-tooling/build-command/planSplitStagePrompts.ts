// @harness-uid u_kw7hf3onif
import type { PlannedLayout } from './layoutParts.types';
import type { RepoModule } from './moduleCatalog.types';
import { mainStepPrompt } from './designPlanStagePrompts';
import { planSplitBudgets } from './planStageSplit';
import type { DataNeed, ElementRegion } from './planStageSplit.types';

const dataRegionHeader =
	'Step 1. Plan the real non-visual CODE MODULES (stores, API clients, data sources, helpers, actions, controllers) needed by THIS region slice. Do NOT list individual UI fields or labels. Return only new cohesive modules not already listed (or empty array if already covered).';

const dataMatchHeader =
	'Step 1b. Match each planned non-visual code module below against Existing repo modules: set repoPath to an exact path from the list with status "exists" (use as-is) or "changes" (needs update), or set repoPath to "NEW" with status "new". Never invent a path not in Existing repo modules. Return every listed module in the same order.';

const sharedRegionHeader =
	'Step 3. Enumerate reusable shared UI components visible in THIS region slice (card frame, repeated row/card item, label-value pair, chips/badges, progress bar, inputs, toggles, tables, and distinct button kinds like "Action button" or "Icon button"). Never mint single-use wrappers around library parts; skip plain text, layout wrappers, opaque browser viewports, and decorative icons. Use reuse/adapt with exact library/primitive name when matched, else new with empty library. For usedBy use exact section or component names.';

const clampPrompt = (parts: string[]) =>
	parts.filter(Boolean).join('\n').slice(0, planSplitBudgets.maxChunkPromptChars);

/** Compact per-region Step 1 discovery prompt bounded to maxChunkPromptChars. */
export function dataRegionPrompt(ctx: {
	name: string;
	guidance: string;
	outline: string;
	region: ElementRegion;
	totalRegions: number;
	priorNames: string[];
	alternates?: string;
}): string {
	return clampPrompt([
		dataRegionHeader,
		ctx.guidance,
		`Page ${ctx.name} outline: ${ctx.outline}`,
		ctx.priorNames.length
			? `Already proposed modules (omit duplicates): ${JSON.stringify(ctx.priorNames)}`
			: '',
		`Region ${ctx.region.index + 1}/${ctx.totalRegions} (${ctx.region.label}):\n${ctx.region.inventory}`,
		ctx.alternates ? `Alternate layouts summary: ${ctx.alternates}` : ''
	]);
}

/** Compact Step 1b batch prompt matching <=3 planned modules against <=14 shortlisted repo modules. */
export function dataMatchPrompt(batch: DataNeed[], candidates: RepoModule[]): string {
	const list = candidates.map((e) => `- ${e.path}: ${e.summary.slice(0, 90)}`).join('\n');
	return clampPrompt([
		dataMatchHeader,
		'Modules to match: ' + JSON.stringify(batch),
		'Existing repo modules:\n' + list
	]);
}

/** Compact per-region Step 2 main-section prompt bounded to maxChunkPromptChars. */
export function mainRegionPrompt(ctx: {
	name: string;
	layouts: PlannedLayout[];
	guidance: string;
	outline: string;
	region: ElementRegion;
	totalRegions: number;
	priorSections: string[];
	dataNames: string[];
}): string {
	return clampPrompt([
		mainStepPrompt(ctx.layouts),
		'Focus ONLY on this region slice. If it continues an already-named section, reuse its exact name or return an empty sections list.',
		ctx.guidance,
		`Page ${ctx.name} outline: ${ctx.outline}`,
		ctx.priorSections.length
			? `Already named sections: ${JSON.stringify(ctx.priorSections)}`
			: '',
		ctx.dataNames.length ? `Planned code modules: ${JSON.stringify(ctx.dataNames)}` : '',
		`Region ${ctx.region.index + 1}/${ctx.totalRegions} (${ctx.region.label}):\n${ctx.region.inventory}`
	]);
}

/** Compact per-region Step 3 shared-component prompt bounded to maxChunkPromptChars. */
export function sharedRegionPrompt(ctx: {
	guidance: string;
	region: ElementRegion;
	totalRegions: number;
	owners: string[];
	knownLibrary: string[];
	priorParts: string[];
}): string {
	return clampPrompt([
		sharedRegionHeader,
		ctx.guidance,
		'Page sections ' + JSON.stringify(ctx.owners),
		ctx.knownLibrary.length ? 'Known library & shared primitives ' + JSON.stringify(ctx.knownLibrary) : '',
		ctx.priorParts.length
			? `Already listed shared components (reuse exact name to add usedBy, or skip): ${JSON.stringify(ctx.priorParts)}`
			: '',
		`Region ${ctx.region.index + 1}/${ctx.totalRegions} (${ctx.region.label}):\n${ctx.region.inventory}`
	]);
}
