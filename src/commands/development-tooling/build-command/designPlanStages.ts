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
		'Approved primary design for ' +
		name +
		'\n' +
		elementText(collapseOpaqueElements(primaryElements ?? boards[0].elements)) +
		'\nAlternate approved designs (include only parts visible on the primary): ' +
		JSON.stringify(alternates)
	);
}

function proposeDataStage(
	session: Session,
	ctx: { guidance: string; inventory: string; repoModules: RepoModuleCatalog; feedback?: string }
) {
	const prompt = withReviewFeedback(
		dataPrompt(ctx.guidance, ctx.inventory, ctx.repoModules),
		ctx.feedback
	);
	return proposeDesignPlan(
		session,
		{ stage: 'data', schema: dataStage, images: [], prompt },
		(r) => {
			const names = r.data.map((x) => x.name);
			distinct(names);
			assertNoForbiddenPlanNames('non-visual module', names);
			validateStep1Modules(r.data, ctx.repoModules);
		}
	);
}

export async function runDesignStages(
	input: ProposalInput,
	run: string,
	boards: BoardDesign[],
	library: BoardDesign[]
) {
	const session = stageSession(input, run),
		name = input.name,
		layouts = boards[0].layouts ?? [],
		repoModules = boards[0].repoModules ?? emptyCatalog,
		guidance = stageGuidance(layouts),
		sectionInventory = boardInventory(
			name,
			boards,
			elementsOutsideLayouts(boards[0].elements, layouts)
		);
	const data = await proposeDataStage(session, {
		guidance,
		inventory: boardInventory(name, boards),
		repoModules,
		feedback: input.feedback
	});
	const mainPrompt = withReviewFeedback(
		[mainStepPrompt(layouts), guidance, sectionInventory, JSON.stringify(data.data)].join('\n'),
		input.feedback
	);
	const main = await proposeDesignPlan(
		session,
		{ stage: 'main', schema: mainStage, images: [], prompt: mainPrompt },
		(r) => {
			const sectionNames = r.sections.map((x) => x.name);
			distinct([name, ...sectionNames]);
			assertNoForbiddenPlanNames('page section', sectionNames);
			checkNotRedrawn(sectionNames, layouts);
		}
	);
	const owners = [name, ...layouts.map((l) => l.name), ...main.sections.map((x) => x.name)];
	const shared = await sharedComponents(
		session,
		{
			inventory: sectionInventory,
			owners,
			layouts,
			guidance,
			feedback: input.feedback,
			sharedLibrary: boards[0].sharedLibrary
		},
		library
	);
	return { data, main, shared, steps: session.attempts, crops: [] as DesignPicture[] };
}

async function sharedComponents(
	session: Session,
	ctx: {
		inventory: string;
		owners: string[];
		layouts: PlannedLayout[];
		guidance: string;
		feedback?: string;
		sharedLibrary?: BoardDesign['sharedLibrary'];
	},
	library: BoardDesign[]
) {
	const lib = library.map((b) => ({ name: b.picture.name, inventory: elementText(b.elements) }));
	const known = [
		...new Set([...lib.map((l) => l.name), ...(ctx.sharedLibrary ?? []).map((e) => e.name)])
	];
	const settle = (parts: SharedPart[]) => settleSharedParts(parts, ctx.owners, known);
	let required: string[] = [];
	const prompt = withReviewFeedback(
		[
			buildSharedPrompt(ctx.layouts),
			ctx.guidance,
			ctx.inventory,
			'Page sections ' + JSON.stringify(ctx.owners),
			'Design library ' + JSON.stringify(lib),
			...(ctx.sharedLibrary?.length
				? ['Existing shared primitives ' + JSON.stringify(ctx.sharedLibrary.map((e) => e.name))]
				: [])
		].join('\n'),
		ctx.feedback
	);
	const proposed = await proposeDesignPlan(
		session,
		{ stage: 'shared', schema: sharedStage, images: [], prompt },
		(r) => {
			// Names, owners and library fields are settled by code; only what code cannot decide goes back to a model.
			const parts = settle(r.components).components.map((x) => x.name);
			distinct([...ctx.owners, ...parts]);
			assertNoForbiddenPlanNames('shared component', parts);
			checkNotRedrawn(parts, ctx.layouts);
			if (required.some((n) => !parts.includes(n)))
				throw new ExpectedCliError(
					'Metadata repair must retain every previously proposed component name: ' +
						required.join(', ')
				);
			required = parts;
		}
	);
	const settled = settle(proposed.components);
	await writeFile(
		join(session.run, 'shared-settled.json'),
		JSON.stringify(settled, null, 2) + '\n'
	);
	return { components: settled.components };
}
export type { BoardDesign } from './designPlanStages.types';
