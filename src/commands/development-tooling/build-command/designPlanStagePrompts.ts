// @harness-uid u_kw7hf3onif
import type { PlannedLayout } from './layoutParts.types';
import type { RepoModuleCatalog } from './moduleCatalog.types';
import { forbiddenPlanTermsGuidance } from './planForbiddenTerms';

const moduleStepPrompt =
	'Step 1. Plan the real non-visual CODE MODULES this page needs: stores, API clients/endpoints, data-fetching sources, pure helpers (grouping, filtering, sorting, formatting), mutation actions, and state/dialog controllers. Do NOT list individual UI data fields, static text, or labels (never list "Task name", "Run time", "Dialog title", "Row number", or "Field name" as separate modules — group them into the store, API, helper, action, or controller module that owns them, such as "Scheduled tasks store / API", "Day-grouping helper", "Filter state", "Create-schedule action", "Dialog open/close controller"). Aim for 4 to 9 cohesive code modules (maximum 12). Match each module against Existing repo modules below: set repoPath to the exact path from that list with status "exists" (use as-is) or "changes" (needs update), or set repoPath to "NEW" with status "new". Never invent a path not in Existing repo modules.';

const baseGuidance =
	'Use plain names. The inventory describes the rendered approved design. Ignore the app shell around the page: the sidebar, workspace name, global navigation and account links. Ignore hidden dialogs and other screens. Do not speculate about implementation. ' +
	forbiddenPlanTermsGuidance;

const sharedPrompt =
	'Step 3. Enumerate the shared components within these sections: the reusable building blocks a design system would hold, not page layout. Walk each section from top to bottom and list each kind once. Check for each of these and list the ones that are visible: a dialog surface, when the first inventory row is a dialog, meaning the whole dialog cut from that row; a card frame, meaning the bordered or filled box around content, listed on its own (never mint a single-use new card/wrapper around CardFrame or another library part — collapse single-use wrappers into the main section using the library part directly; when a new composite card such as ProjectCard is built on CardFrame, plan it as ONE part — the card, noting that it composes CardFrame — and do not list CardFrame separately for that same element; chat or conversation message bubbles are their own "Message bubble" role with incoming/outgoing variants, never CardFrame); each list, including a settings list of label and control rows, and separately its repeated item (call a wide horizontal strip a row, and a boxy tile or card a card — never call a tile a row; do not mint single-use list or row wrappers inside a card when a label-value pair already covers its rows); a label and value pair; chips, tags and status badges; a progress bar or a meter, described as its track and fill alone, since a count or caption beside it is separate text; text inputs; toggles; tables; and each distinct button kind, named by kind (one "Action button" covering primary, secondary and plain variants, a separate dialog close X button mapped to IconOnlyCloseButton that never merges with a different-role icon button like Send, and one "Icon button" covering other icon-only toolbar buttons — never list Back/Forward/Reload/Keyboard or Take over/End session as separate components). Leave out layout wrappers, rows inside a card, plain text fragments/headings/labels/status lines (text styles are tokens, not components), embedded/remote page content inside a browser viewport (opaque), and decorative icons. Give every component a name that differs from each section name and from the other components. Describe what each part is and visibly shows; do not guess its layout direction or amounts. Then compare the design library and existing shared primitives. Use reuse or adapt with the exact library name when matched; otherwise new and an empty library. For usedBy use exact names of sections or component rows.';

const dialogSurfaceClause =
	'a dialog surface, when the first inventory row is a dialog, meaning the whole dialog cut from that row; ';

/** Builds the Step 1 prompt for non-visual code modules or data/behavior needs. */
export function dataPrompt(
	guidance: string,
	inventory: string,
	catalog: RepoModuleCatalog
): string {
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

/** Builds shared naming and layout-exclusion guidance for all plan stages. */
export function stageGuidance(layouts: PlannedLayout[]): string {
	if (!layouts.length) return baseGuidance;
	const names = layouts.map((l) => `${l.name} (${l.id}, ${l.layoutRole})`).join(', ');
	const topBar = layouts.some((l) => l.layoutRole === 'page-header')
		? ''
		: ' top-bar elements are ordinary page content and should be planned normally.';
	return (
		`Use plain names. The inventory describes the rendered approved design. Shared layout components are already planned separately: ${names}. ` +
		`Do NOT list any of these layout components (sidebar, app shell, page/dialog header, dialog/sheet frame, or phone tab bar) as a main page section or as a shared component;${topBar} ` +
		'Only list page-specific content sections in Step 2 and reusable UI controls in Step 3 — a part is either page-specific or shared, never both. Ignore hidden dialogs and other screens. Do not speculate about implementation. ' +
		forbiddenPlanTermsGuidance
	);
}

/** Builds the Step 2 prompt for main page-specific content sections. */
export function mainStepPrompt(layouts: PlannedLayout[]): string {
	if (!layouts.length) {
		return 'Step 2. Identify ONLY the page-specific sections, including distinct sidebar sections. One section per contiguous group. Group repeated instances. Exclude the root and shared/reusable controls (never label a main section as "Reusable control" — those belong only in Step 3 Shared components).';
	}
	const topBar = layouts.some((l) => l.layoutRole === 'page-header')
		? ''
		: '; top-bar elements ARE ordinary page content';
	return `Step 2. Identify ONLY the page-specific content sections using ONLY elements present in the inventory below. One section per contiguous group. Group repeated instances. Exclude the root, shared controls, reusable rows/groups/button bars/composers (never label a main section as "Reusable control" — those belong only in Step 3 Shared components), and anything inside the shared layout components (never create a section for sidebar nav or a dialog/page header that is already in Layout components${topBar}).`;
}

/** Builds the Step 3 prompt for shared components, omitting dialog surface when already a layout. */
export function buildSharedPrompt(layouts: PlannedLayout[]): string {
	const hasDialogLayout = layouts.some((l) => l.layoutRole === 'dialog-frame');
	return hasDialogLayout ? sharedPrompt.replace(dialogSurfaceClause, '') : sharedPrompt;
}
