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
import type { SharedPart } from './settleSharedParts.types';
import { redrawnLayoutNameFault } from './layoutPlanFault';
import type { LayoutRole, PlannedLayout } from './layoutParts.types';
import { validateStep1Modules } from './modulePlanFault';
import type { RepoModuleCatalog } from './moduleCatalog.types';
import { listSharedPrimitives } from './sharedPrimitivesCatalog';
import { withReviewFeedback } from './reviewFeedback';
const moduleStepPrompt =
	'Step 1. Plan the real non-visual CODE MODULES this page needs: stores, API clients/endpoints, data-fetching sources, pure helpers (grouping, filtering, sorting, formatting), mutation actions, and state/dialog controllers. Inspect every interactive button and icon action in the inventory (including per-row check/complete, clock/snooze/schedule, edit, delete, expand/Show N more, and header/toolbar actions) and plan a mutation action or handler module for each distinct user action. Do NOT list individual UI data fields, static text, or labels (never list "Task name", "Run time", "Dialog title", "Row number", or "Field name" as separate modules — group them into the store, API, helper, action, or controller module that owns them). Aim for 4 to 9 cohesive code modules (maximum 12). Match each module against Existing repo modules below: set repoPath to the exact path from that list with status "exists" (use as-is) or "changes" (needs update), or set repoPath to "NEW" with status "new". Never invent a path not in Existing repo modules.';
const emptyCatalog: RepoModuleCatalog = { entries: [], allPaths: new Set() };
function dataPrompt(guidance: string, inventory: string, catalog: RepoModuleCatalog) {
	if (!catalog.allPaths.size) {
		return [
			'Step 1. Infer the data and behavior required by this page, including mutation actions for every interactive button or icon control (per-row check/complete, clock/snooze/schedule, expand/Show N more, and header actions). State each need and the visible part that uses it.',
			guidance,
			inventory
		].join('\n');
	}
	const list = catalog.entries.map((e) => `- ${e.path}: ${e.summary}`).join('\n');
	return [moduleStepPrompt, guidance, 'Existing repo modules:\n' + list, inventory].join('\n');
}
const contentHoldingLayouts = new Set<LayoutRole>(['dialog-frame', 'app-shell']);
function elementsOutsideLayouts(elements: Elements, layouts: PlannedLayout[]) {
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
	return (
		'Use plain names. The inventory describes the rendered approved design. Shared layout components are already planned separately: ' +
		names +
		'. Do NOT list any of these layout components (sidebar, app shell, page/dialog header, dialog/sheet frame, or phone tab bar) as a main page section or as a shared component; top-bar elements are ordinary page content and should be planned normally. Only list page-specific content sections and reusable UI controls. Ignore hidden dialogs and other screens. Do not speculate about implementation.'
	);
}
const checkNotRedrawn = (names: string[], layouts: PlannedLayout[]) => {
	for (const part of names) {
		const fault = redrawnLayoutNameFault(part, layouts);
		if (fault) throw new ExpectedCliError(fault);
	}
};
const sharedPrompt =
	'Step 3. Enumerate the shared components within these sections: the reusable building blocks a design system would hold, not page layout. Walk each section from top to bottom and list each kind once (do not duplicate any part already listed in Page sections under another name). Check for each of these and list ONLY the ones visible on the primary artboard (document Tablet/Phone variants and Tablet/Phone-only controls such as Show N more or compact phone header icon badges inside the enclosing component description—NEVER list a Tablet-only or Phone-only control as its own row, because every row is cropped from the primary artboard): a dialog surface, when the first inventory row is a dialog, meaning the whole dialog cut from that row; a card frame, meaning the bordered or filled box around content, listed on its own as well as any specific card built from it; a section heading; each list, including a settings list of label and control rows, and separately its repeated row; a label and value pair; chips, tags and status badges; a progress bar or a meter, described as its track and fill alone, since a count or caption beside it is separate text; text inputs; toggles; tables; and each distinct button, such as an add button or an icon-only action. Leave out layout wrappers, rows inside a card, plain text lines and decorative icons. Give every component a name that differs from each section name and from the other components. Describe what each part is and visibly shows; do not guess its layout direction or amounts. Then compare against both Design library and Existing shared-primitives below: use reuse (or adapt when a variant/extension is needed) and set library to the EXACT component filename stem (e.g. "StatusChip", "ScheduleButton", "CanvasListRow", never "Existing shared-primitives"); use new and an empty library only when nothing fits, and state why in the description. For usedBy use exact names of sections or component rows.';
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
		.map((b) => ({ name: b.picture.name, elements: elementText(b.elements) }));
	return (
		'Approved primary design for ' +
		name +
		'\n' +
		elementText(primaryElements ?? boards[0].elements) +
		'\nAlternate approved designs (Tablet/Phone — include responsive variants and any controls or parts that only appear on Tablet or Phone, such as Show N more or compact header icon badges): ' +
		JSON.stringify(alternates)
	);
}
const mainStepPrompt = (layouts: PlannedLayout[]) =>
	layouts.length
		? 'Step 2. Identify the main page-specific content sections using ONLY elements present in the primary inventory below (describe Tablet/Phone-only controls such as Show N more in the enclosing section description, never as a separate primary section). One section per contiguous group. Group repeated instances. Exclude the root, individual repeated shared controls (never list chips, badges, buttons, single rows, or list items as main sections — those belong only in Step 3), and anything inside the shared layout components (never create a section for sidebar nav or a dialog/page header that is already in Layout components; top-bar elements ARE ordinary page content).'
		: 'Step 2. Identify the main page-specific sections, including distinct sidebar sections. One section per contiguous group. Group repeated instances. Exclude the root and individual repeated shared controls (chips, badges, buttons, single rows, list items belong only in Step 3).';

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
		inventory = boardInventory(name, boards),
		sectionInventory = boardInventory(
			name,
			boards,
			elementsOutsideLayouts(boards[0].elements, layouts)
		);
	const data = await proposeDataStage(session, {
		guidance,
		inventory,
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
	const existingPrimitives =
		boards[0].existingPrimitives ?? (await listSharedPrimitives(process.cwd()));
	const shared = await sharedComponents(
		session,
		{ inventory, owners, layouts, guidance, existingPrimitives, feedback: input.feedback },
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
		existingPrimitives: string[];
		feedback?: string;
	},
	library: BoardDesign[]
) {
	const lib = library.map((b) => ({ name: b.picture.name, inventory: elementText(b.elements) }));
	const settle = (parts: SharedPart[]) =>
		settleSharedParts(
			parts,
			ctx.owners,
			lib.map((l) => l.name),
			ctx.existingPrimitives
		);
	let required: string[] = [];
	const prompt = withReviewFeedback(
		[
			buildSharedPrompt(ctx.layouts),
			ctx.guidance,
			ctx.inventory,
			'Page sections ' + JSON.stringify(ctx.owners)
		]
			.concat('Design library ' + JSON.stringify(lib))
			.concat('Existing shared-primitives ' + JSON.stringify(ctx.existingPrimitives))
			.join('\n'),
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
