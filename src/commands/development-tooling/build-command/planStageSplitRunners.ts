// @harness-uid u_kw7hf3onif
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';
import { dataStage, mainStage, proposeDesignPlan, sharedStage } from './designPlanProposal';
import type { Session } from './designPlanStages.types';
import type { PlannedLayout } from './layoutParts.types';
import type { RepoModuleCatalog } from './moduleCatalog.types';
import { validateStep1Modules } from './modulePlanFault';
import { assertNoForbiddenPlanNames } from './planForbiddenTerms';
import {
	dataMatchPrompt,
	dataRegionPrompt,
	mainRegionPrompt,
	sharedRegionPrompt
} from './planSplitStagePrompts';
import {
	chunkArray,
	mergeDataNeeds,
	mergeMainSections,
	mergeSharedComponents,
	rankRepoModulesForBatch
} from './planStageMerge';
import { planSplitBudgets } from './planStageSplit';
import type { DataModule, DataNeed, ElementRegion, MainSection, SharedComponent } from './planStageSplit.types';
import { redrawnLayoutNameFault } from './layoutPlanFault';
import { withReviewFeedback } from './reviewFeedback';
import { settleSharedParts } from './settleSharedParts';

const word = z.string().trim().min(1);
const dataDiscoveryStage = z.object({
	data: z.array(z.object({ name: word, description: word, usedBy: z.array(word).min(1) }))
});

function distinctNames(names: string[]) {
	const seen = new Set<string>();
	const twice = names.filter((n) => seen.size === seen.add(n.toLowerCase()).size);
	if (twice.length)
		throw new ExpectedCliError(
			'Give distinct names for distinct parts. Rename: ' + [...new Set(twice)].join(', ')
		);
}

function checkNotRedrawn(names: string[], layouts: PlannedLayout[]) {
	for (const part of names) {
		const fault = redrawnLayoutNameFault(part, layouts);
		if (fault) throw new ExpectedCliError(fault);
	}
}

async function discoverDataRegions(
	session: Session,
	ctx: {
		name: string;
		guidance: string;
		outline: string;
		regions: ElementRegion[];
		alternates: string;
		feedback?: string;
	}
): Promise<DataNeed[]> {
	const priorNames: string[] = [];
	const batches: DataNeed[][] = [];
	for (const region of ctx.regions) {
		const raw = dataRegionPrompt({
			name: ctx.name,
			guidance: ctx.guidance,
			outline: ctx.outline,
			region,
			totalRegions: ctx.regions.length,
			priorNames,
			alternates: region.index === 0 ? ctx.alternates : ''
		});
		const prompt = withReviewFeedback(raw, ctx.feedback);
		const part = await proposeDesignPlan(
			session,
			{ stage: 'data-part-' + region.index, schema: dataDiscoveryStage, images: [], prompt },
			(r) => {
				const names = r.data.map((x) => x.name);
				distinctNames(names);
				assertNoForbiddenPlanNames('non-visual module', names);
			}
		);
		batches.push(part.data);
		for (const item of part.data)
			if (!priorNames.some((n) => n.toLowerCase() === item.name.toLowerCase()))
				priorNames.push(item.name);
	}
	return mergeDataNeeds(batches);
}

/** Splits Step 1 data/module planning into bounded per-region discovery + <=3-module repo matching. */
export async function runSplitDataStage(
	session: Session,
	ctx: {
		name: string;
		guidance: string;
		outline: string;
		regions: ElementRegion[];
		alternates: string;
		repoModules: RepoModuleCatalog;
		feedback?: string;
	}
): Promise<{ data: DataModule[] }> {
	const discovered = await discoverDataRegions(session, ctx);
	if (!ctx.repoModules.allPaths.size) return { data: discovered };
	const batches = chunkArray(discovered, planSplitBudgets.maxDataModulesPerMatchCall);
	const matched: DataModule[] = [];
	for (const [idx, batch] of batches.entries()) {
		const candidates = rankRepoModulesForBatch(ctx.repoModules.entries, batch);
		const prompt = withReviewFeedback(dataMatchPrompt(batch, candidates), ctx.feedback);
		const res = await proposeDesignPlan(
			session,
			{ stage: 'data-match-' + idx, schema: dataStage, images: [], prompt },
			(r) => {
				if (r.data.length !== batch.length)
					throw new ExpectedCliError(`Return all ${batch.length} modules with repoPath and status.`);
				assertNoForbiddenPlanNames(
					'non-visual module',
					r.data.map((x) => x.name)
				);
				validateStep1Modules(r.data, ctx.repoModules);
			}
		);
		matched.push(...res.data);
	}
	distinctNames(matched.map((x) => x.name));
	validateStep1Modules(matched, ctx.repoModules);
	return { data: matched };
}

/** Splits Step 2 main-section planning into bounded per-region calls and merges deterministically. */
export async function runSplitMainStage(
	session: Session,
	ctx: {
		name: string;
		layouts: PlannedLayout[];
		guidance: string;
		outline: string;
		regions: ElementRegion[];
		dataNames: string[];
		feedback?: string;
	}
): Promise<{ sections: MainSection[] }> {
	const priorSections: string[] = [];
	const batches: MainSection[][] = [];
	for (const region of ctx.regions) {
		const raw = mainRegionPrompt({
			name: ctx.name,
			layouts: ctx.layouts,
			guidance: ctx.guidance,
			outline: ctx.outline,
			region,
			totalRegions: ctx.regions.length,
			priorSections,
			dataNames: ctx.dataNames
		});
		const prompt = withReviewFeedback(raw, ctx.feedback);
		const part = await proposeDesignPlan(
			session,
			{ stage: 'main-part-' + region.index, schema: mainStage, images: [], prompt },
			(r) => {
				const names = r.sections.map((x) => x.name);
				distinctNames([ctx.name, ...names]);
				assertNoForbiddenPlanNames('page section', names);
				checkNotRedrawn(names, ctx.layouts);
			}
		);
		batches.push(part.sections);
		for (const sec of part.sections)
			if (!priorSections.some((n) => n.toLowerCase() === sec.name.toLowerCase()))
				priorSections.push(sec.name);
	}
	const merged = mergeMainSections(batches);
	const mergedNames = merged.map((x) => x.name);
	distinctNames([ctx.name, ...mergedNames]);
	assertNoForbiddenPlanNames('page section', mergedNames);
	checkNotRedrawn(mergedNames, ctx.layouts);
	return { sections: merged };
}

/** Splits Step 3 shared-component planning into bounded per-region calls and merges deterministically. */
export async function runSplitSharedStage(
	session: Session,
	ctx: {
		regions: ElementRegion[];
		owners: string[];
		layouts: PlannedLayout[];
		guidance: string;
		known: string[];
		feedback?: string;
	}
): Promise<{ components: SharedComponent[] }> {
	const priorParts: string[] = [];
	const batches: SharedComponent[][] = [];
	const settle = (parts: SharedComponent[]) => settleSharedParts(parts, ctx.owners, ctx.known);
	for (const region of ctx.regions) {
		const raw = sharedRegionPrompt({
			guidance: ctx.guidance,
			region,
			totalRegions: ctx.regions.length,
			owners: ctx.owners,
			knownLibrary: ctx.known,
			priorParts
		});
		const prompt = withReviewFeedback(raw, ctx.feedback);
		const part = await proposeDesignPlan(
			session,
			{ stage: 'shared-part-' + region.index, schema: sharedStage, images: [], prompt },
			(r) => {
				const names = settle(r.components).components.map((x) => x.name);
				distinctNames([...ctx.owners, ...names]);
				assertNoForbiddenPlanNames('shared component', names);
				checkNotRedrawn(names, ctx.layouts);
			}
		);
		batches.push(part.components);
		for (const item of part.components)
			if (!priorParts.some((n) => n.toLowerCase() === item.name.toLowerCase()))
				priorParts.push(item.name);
	}
	const settled = settle(mergeSharedComponents(batches));
	const finalNames = settled.components.map((x) => x.name);
	distinctNames([...ctx.owners, ...finalNames]);
	assertNoForbiddenPlanNames('shared component', finalNames);
	checkNotRedrawn(finalNames, ctx.layouts);
	await writeFile(join(session.run, 'shared-settled.json'), JSON.stringify(settled, null, 2) + '\n');
	return { components: settled.components };
}
