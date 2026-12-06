// @harness-uid u_kw7hf3onif
import type { BoardDesign, Session } from './designPlanStages.types';
import type { DesignPicture } from './designPlanPictures';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import {
	dataStage,
	mainStage,
	proposeDesignPlan,
	sharedStage,
	stageSession,
	type ProposalInput
} from './designPlanProposal';
import { elementText } from './designCropCandidates';
import type { Elements } from './designCropCandidates.types';
import { settleSharedParts } from './settleSharedParts';
import { collapseOpaqueElements } from './sharedPartFilters';
import type { SharedPart } from './settleSharedParts.types';
import { redrawnLayoutNameFault } from './layoutPlanFault';
import type { LayoutRole, PlannedLayout } from './layoutParts.types';
import { validateStep1Modules } from './modulePlanFault';
import {
	buildSharedPrompt,
	dataPrompt,
	mainStepPrompt,
	stageGuidance
} from './designPlanStagePrompts';
import { assertNoForbiddenPlanNames } from './planForbiddenTerms';
import { hasRecordedStage } from './planReplay';
import {
	compactAlternates,
	pageOutline,
	partitionElementRegions,
	planSplitBudgets
} from './planStageSplit';
import type { ElementRegion } from './planStageSplit.types';
import { runSplitDataStage, runSplitMainStage, runSplitSharedStage } from './planStageSplitRunners';
import type { RepoModuleCatalog } from './moduleCatalog.types';
import { withReviewFeedback } from './reviewFeedback';

const emptyCatalog: RepoModuleCatalog = { entries: [], allPaths: new Set() };
const contentHoldingLayouts = new Set<LayoutRole>(['dialog-frame', 'app-shell']);

export function elementsOutsideLayouts(elements: Elements, layouts: PlannedLayout[]) {
	const excluded = new Set(
		layouts
			.filter((l) => l.artboardIndex === 0 && !contentHoldingLayouts.has(l.layoutRole))
			.map((l) => l.elementId)
	);
	if (!excluded.size) return elements;
	const hidden = new Set(excluded);
	for (const el of elements) if (hidden.has(el.parent)) hidden.add(el.id);
	return elements.filter((el) => !hidden.has(el.id));
}

const checkNotRedrawn = (names: string[], layouts: PlannedLayout[]) => {
	for (const part of names) {
		const fault = redrawnLayoutNameFault(part, layouts);
		if (fault) throw new ExpectedCliError(fault);
	}
};

function distinct(names: string[]) {
	const seen = new Set<string>();
	const twice = names.filter((n) => seen.size === seen.add(n.toLowerCase()).size);
	if (twice.length)
		throw new ExpectedCliError(
			'Give distinct names for distinct parts. Rename: ' + [...new Set(twice)].join(', ')
		);
}

function boardInventory(name: string, boards: BoardDesign[], primaryElements?: Elements) {
	const alternates = boards.slice(1).map((b) => ({
		name: b.picture.name,
		elements: elementText(collapseOpaqueElements(b.elements))
	}));
	return (
		`Approved primary design for ${name}\n` +
		elementText(collapseOpaqueElements(primaryElements ?? boards[0].elements)) +
		'\nAlternate approved designs (include only parts visible on the primary): ' +
		JSON.stringify(alternates)
	);
}

async function isLegacyReplay(replies: string | undefined, stage: string) {
	if (!replies) return false;
	return (await hasRecordedStage(replies, stage)) && !(await hasRecordedStage(replies, `${stage}-part-0`));
}

interface StageContext {
	name: string;
	layouts: PlannedLayout[];
	guidance: string;
	inventory: string;
	sectionInventory: string;
	outline: string;
	regions: ElementRegion[];
	alternates: string;
	repoModules: RepoModuleCatalog;
	feedback?: string;
}

async function proposeDataStage(session: Session, ctx: StageContext) {
	const prompt = withReviewFeedback(
		dataPrompt(ctx.guidance, ctx.inventory, ctx.repoModules),
		ctx.feedback
	);
	const fitsSingle =
		(await isLegacyReplay(session.input.replies, 'data')) ||
		(ctx.regions.length <= 1 &&
			prompt.length <= planSplitBudgets.maxSingleStagePromptChars &&
			ctx.repoModules.entries.length <= planSplitBudgets.maxRepoModulesPerCall);
	if (!fitsSingle) return runSplitDataStage(session, ctx);
	return proposeDesignPlan(session, { stage: 'data', schema: dataStage, images: [], prompt }, (r) => {
		const names = r.data.map((x) => x.name);
		distinct(names);
		assertNoForbiddenPlanNames('non-visual module', names);
		validateStep1Modules(r.data, ctx.repoModules);
	});
}

async function proposeMainStage(session: Session, ctx: StageContext, data: { name: string }[]) {
	const prompt = withReviewFeedback(
		[mainStepPrompt(ctx.layouts), ctx.guidance, ctx.sectionInventory, JSON.stringify(data)].join('\n'),
		ctx.feedback
	);
	const fitsSingle =
		(await isLegacyReplay(session.input.replies, 'main')) ||
		(ctx.regions.length <= 1 && prompt.length <= planSplitBudgets.maxSingleStagePromptChars);
	if (!fitsSingle)
		return runSplitMainStage(session, { ...ctx, dataNames: data.map((d) => d.name) });
	return proposeDesignPlan(session, { stage: 'main', schema: mainStage, images: [], prompt }, (r) => {
		const sectionNames = r.sections.map((x) => x.name);
		distinct([ctx.name, ...sectionNames]);
		assertNoForbiddenPlanNames('page section', sectionNames);
		checkNotRedrawn(sectionNames, ctx.layouts);
	});
}

async function sharedComponents(
	session: Session,
	ctx: StageContext & { owners: string[]; sharedLibrary?: BoardDesign['sharedLibrary'] },
	library: BoardDesign[]
) {
	const lib = library.map((b) => ({ name: b.picture.name, inventory: elementText(b.elements) }));
	const known = [
		...new Set([...lib.map((l) => l.name), ...(ctx.sharedLibrary ?? []).map((e) => e.name)])
	];
	const prompt = withReviewFeedback(
		[
			buildSharedPrompt(ctx.layouts),
			ctx.guidance,
			ctx.sectionInventory,
			'Page sections ' + JSON.stringify(ctx.owners),
			'Design library ' + JSON.stringify(lib),
			...(ctx.sharedLibrary?.length
				? ['Existing shared primitives ' + JSON.stringify(ctx.sharedLibrary.map((e) => e.name))]
				: [])
		].join('\n'),
		ctx.feedback
	);
	const fitsSingle =
		(await isLegacyReplay(session.input.replies, 'shared')) ||
		(ctx.regions.length <= 1 && prompt.length <= planSplitBudgets.maxSingleStagePromptChars);
	if (!fitsSingle) return runSplitSharedStage(session, { ...ctx, known });
	const settle = (parts: SharedPart[]) => settleSharedParts(parts, ctx.owners, known);
	let required: string[] = [];
	const proposed = await proposeDesignPlan(
		session,
		{ stage: 'shared', schema: sharedStage, images: [], prompt },
		(r) => {
			const parts = settle(r.components).components.map((x) => x.name);
			distinct([...ctx.owners, ...parts]);
			assertNoForbiddenPlanNames('shared component', parts);
			checkNotRedrawn(parts, ctx.layouts);
			if (required.some((n) => !parts.includes(n)))
				throw new ExpectedCliError(
					'Metadata repair must retain every previously proposed component name: ' + required.join(', ')
				);
			required = parts;
		}
	);
	const settled = settle(proposed.components);
	await writeFile(join(session.run, 'shared-settled.json'), JSON.stringify(settled, null, 2) + '\n');
	return { components: settled.components };
}

export async function runDesignStages(
	input: ProposalInput,
	run: string,
	boards: BoardDesign[],
	library: BoardDesign[]
) {
	const session = stageSession(input, run),
		layouts = boards[0].layouts ?? [],
		primaryVisible = elementsOutsideLayouts(boards[0].elements, layouts);
	const ctx: StageContext = {
		name: input.name,
		layouts,
		guidance: stageGuidance(layouts),
		inventory: boardInventory(input.name, boards),
		sectionInventory: boardInventory(input.name, boards, primaryVisible),
		outline: pageOutline(primaryVisible),
		regions: partitionElementRegions(primaryVisible),
		alternates: compactAlternates(boards),
		repoModules: boards[0].repoModules ?? emptyCatalog,
		feedback: input.feedback
	};
	const data = await proposeDataStage(session, ctx);
	const main = await proposeMainStage(session, ctx, data.data);
	const owners = [ctx.name, ...layouts.map((l) => l.name), ...main.sections.map((x) => x.name)];
	const shared = await sharedComponents(
		session,
		{ ...ctx, owners, sharedLibrary: boards[0].sharedLibrary },
		library
	);
	return { data, main, shared, steps: session.attempts, crops: [] as DesignPicture[] };
}

export type { BoardDesign } from './designPlanStages.types';
