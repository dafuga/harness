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
import type { RepoModuleCatalog } from './moduleCatalog.types';
import { withReviewFeedback } from './reviewFeedback';
const moduleStepPrompt =
	'Step 1. Plan the real non-visual CODE MODULES this page needs: stores, API clients/endpoints, data-fetching sources, pure helpers (grouping, filtering, sorting, formatting), mutation actions, and state/dialog controllers. Do NOT list individual UI data fields, static text, or labels (never list "Task name", "Run time", "Dialog title", "Row number", or "Field name" as separate modules — group them into the store, API, helper, action, or controller module that owns them, such as "Scheduled tasks store / API", "Day-grouping helper", "Filter state", "Create-schedule action", "Dialog open/close controller"). Aim for 4 to 9 cohesive code modules (maximum 12). Match each module against Existing repo modules below: set repoPath to the exact path from that list with status "exists" (use as-is) or "changes" (needs update), or set repoPath to "NEW" with status "new". Never invent a path not in Existing repo modules.';
const emptyCatalog: RepoModuleCatalog = { entries: [], allPaths: new Set() };
function dataPrompt(guidance: string, inventory: string, catalog: RepoModuleCatalog) {
	if (!catalog.allPaths.size) {
		return [
			'Step 1. Infer the data and behavior required by this page. State each need and the visible part that uses it.',
			guidance,
			inventory
		].join('\n');
	}
	const list = catalog.entries.map((e) => `- ${e.path}: ${e.summary}`).join('\n');
	return [moduleStepPrompt, guidance, 'Existing repo modules:\n' + list, inventory].join('\n');
}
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
const baseGuidance =
	'Use plain names. The inventory describes the rendered approved design. Ignore the app shell around the page: the sidebar, workspace name, global navigation and account links. Ignore hidden dialogs and other screens. Do not speculate about implementation.';
function stageGuidance(layouts: PlannedLayout[]) {
	if (!layouts.length) return baseGuidance;
	const names = layouts.map((l) => `${l.name} (${l.id}, ${l.layoutRole})`).join(', ');
	const topBar = layouts.some((l) => l.layoutRole === 'page-header')
		? ''
		: ' top-bar elements are ordinary page content and should be planned normally.';
	return (
		`Use plain names. The inventory describes the rendered approved design. Shared layout components are already planned separately: ${names}. ` +
		`Do NOT list any of these layout components (sidebar, app shell, page/dialog header, dialog/sheet frame, or phone tab bar) as a main page section or as a shared component;${topBar} ` +
		'Only list page-specific content sections and reusable UI controls. Ignore hidden dialogs and other screens. Do not speculate about implementation.'
	);
}
const checkNotRedrawn = (names: string[], layouts: PlannedLayout[]) => {
	for (const part of names) {
		const fault = redrawnLayoutNameFault(part, layouts);
		if (fault) throw new ExpectedCliError(fault);
	}
};
const sharedPrompt =
	'Step 3. Enumerate the shared components within these sections: the reusable building blocks a design system would hold, not page layout. Walk each section from top to bottom and list each kind once. Check for each of these and list the ones that are visible: a dialog surface, when the first inventory row is a dialog, meaning the whole dialog cut from that row; a card frame, meaning the bordered or filled box around content, listed on its own as well as any specific card built from it; each list, including a settings list of label and control rows, and separately its repeated item (call a wide horizontal strip a row, and a boxy tile or card a card — never call a tile a row; do not mint single-use list or row wrappers inside a card when a label-value pair already covers its rows); a label and value pair; chips, tags and status badges; a progress bar or a meter, described as its track and fill alone, since a count or caption beside it is separate text; text inputs; toggles; tables; and each distinct button kind, named by kind (one "Action button" covering primary, secondary and plain variants, and one "Icon button" covering all icon-only toolbar buttons — never list Back/Forward/Reload/Keyboard or Take over/End session as separate components). Leave out layout wrappers, rows inside a card, plain text fragments/headings/labels/status lines (text styles are tokens, not components), embedded/remote page content inside a browser viewport (opaque), and decorative icons. Give every component a name that differs from each section name and from the other components. Describe what each part is and visibly shows; do not guess its layout direction or amounts. Then compare the design library and existing shared primitives. Use reuse or adapt with the exact library name when matched; otherwise new and an empty library. For usedBy use exact names of sections or component rows.';
const dialogSurfaceClause =
	'a dialog surface, when the first inventory row is a dialog, meaning the whole dialog cut from that row; ';
function buildSharedPrompt(layouts: PlannedLayout[]) {
	const hasDialogLayout = layouts.some((l) => l.layoutRole === 'dialog-frame');
	return hasDialogLayout ? sharedPrompt.replace(dialogSurfaceClause, '') : sharedPrompt;
}
function distinct(names: string[]) {
	const seen = new Set<string>();
	const twice = names.filter((n) => seen.size === seen.add(n.toLowerCase()).size);
	if (twice.length)
		throw new ExpectedCliError(
			'Give distinct names for distinct parts. Rename: ' + [...new Set(twice)].join(', ')
		);
}
function boardInventory(name: string, boards: BoardDesign[], primaryElements?: Elements) {
	const alternates = boards
		.slice(1)
		.map((b) => ({ name: b.picture.name, elements: elementText(collapseOpaqueElements(b.elements)) }));
	return (
		'Approved primary design for ' +
		name +
		'\n' +
		elementText(collapseOpaqueElements(primaryElements ?? boards[0].elements)) +
		'\nAlternate approved designs (include only parts visible on the primary): ' +
		JSON.stringify(alternates)
	);
}
const mainStepPrompt = (layouts: PlannedLayout[]) =>
	layouts.length
		? 'Step 2. Identify the main page-specific content sections using ONLY elements present in the inventory below. One section per contiguous group. Group repeated instances. Exclude the root, shared controls, and anything inside the shared layout components (never create a section for sidebar nav or a dialog/page header that is already in Layout components; top-bar elements ARE ordinary page content).'
		: 'Step 2. Identify the main page-specific sections, including distinct sidebar sections. One section per contiguous group. Group repeated instances. Exclude the root and shared controls.';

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
			distinct(r.data.map((x) => x.name));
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
			checkNotRedrawn(sectionNames, layouts);
		}
	);
	const owners = [name, ...layouts.map((l) => l.name), ...main.sections.map((x) => x.name)];
	const shared = await sharedComponents(
		session,
		{ inventory: sectionInventory, owners, layouts, guidance, feedback: input.feedback, sharedLibrary: boards[0].sharedLibrary },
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
	const known = [...new Set([...lib.map((l) => l.name), ...(ctx.sharedLibrary ?? []).map((e) => e.name)])];
	const settle = (parts: SharedPart[]) => settleSharedParts(parts, ctx.owners, known);
	let required: string[] = [];
	const prompt = withReviewFeedback(
		[
			buildSharedPrompt(ctx.layouts),
			ctx.guidance,
			ctx.inventory,
			'Page sections ' + JSON.stringify(ctx.owners),
			'Design library ' + JSON.stringify(lib),
			...(ctx.sharedLibrary?.length ? ['Existing shared primitives ' + JSON.stringify(ctx.sharedLibrary.map((e) => e.name))] : [])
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
