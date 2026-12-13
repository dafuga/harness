// @harness-uid u_kw7hf3onif
// Needs-you generation contract: choices come from released Tracker flag data
// (HomeOpenAsk: 2-4 options {label, effect, recommended?} + optional confirm
// deploy|money|secret). Submission uses POST /api/hub-home/chat via submit-answer
// and submit-other-answer (NeedsYouAnswerFactory); per-sample handlers are refused.

export const NEEDS_FACTORY = 'NeedsYouAnswerFactory';
export const NEEDS_SUBMIT_STEP = 'submit-answer';
export const NEEDS_OTHER_STEP = 'submit-other-answer';
export const NEEDS_SUBMIT_PORT = 'option';
export const NEEDS_SUBMIT_PROP = 'submitAnswer';
export const NEEDS_LOAD_ASK_STEP = 'load-open-ask';
export const NEEDS_LOAD_ASKS_STEP = 'load-open-asks';
export const NEEDS_ANSWER_PATH = '/api/hub-home/chat';
export const NEEDS_HOME_PATH = '/api/hub-home';
export const NEEDS_ANSWER_COMPONENT = 'packages/hub/src/built/pages/HubNeedsYouAnswerPage.svelte';
export const NEEDS_LIST_COMPONENT = 'packages/hub/src/built/pages/HubNeedsYouListPage.svelte';
export const NEEDS_ROUTE = '/needs-you';
const SECTION_HEADING_COMPONENT =
	'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte';
const CARD_FRAME_COMPONENT =
	'packages/reports/src/built/components/shared-primitives/CardFrame.svelte';
const HUB_HOME_CHOICES_COMPONENT =
	'packages/reports/src/components/projects-sessions/hub-home/HubHomeChoices.svelte';

export interface NeedsBindingRow {
	kind: 'action' | 'field' | 'route';
	selector: string;
	label: string;
	component: string;
	prop: string;
	factory: string;
	step: string;
	port: string;
	route?: string;
	apiRequest?: string;
}

const homeGet = 'GET ' + NEEDS_HOME_PATH;
const answerPost = 'POST ' + NEEDS_ANSWER_PATH;
const answerFields = ['title', 'question', 'options', 'confirm'] as const;

export function isNeedsAnswerTarget(target: string): boolean {
	return /(NeedsYouAnswer|HubNeedsYouAnswerPage)/.test(target) && !/List/.test(target);
}
export function isNeedsListTarget(target: string): boolean {
	return /(NeedsYouList|HubNeedsYouListPage)/.test(target);
}

function field(component: string, selector: string, label: string, prop: string): NeedsBindingRow {
	return { kind: 'field', selector, label, component, prop, factory: NEEDS_FACTORY, step: NEEDS_LOAD_ASK_STEP, port: prop, apiRequest: homeGet };
}

function listField(component: string): NeedsBindingRow {
	return { kind: 'field', selector: 'section#ny-list', label: 'Open asks', component, prop: 'asks', factory: NEEDS_FACTORY, step: NEEDS_LOAD_ASKS_STEP, port: 'openAsks', apiRequest: homeGet };
}

/** Answer page: composed across SectionHeading, HubHomeChoices and the page route/question. */
export function needsAnswerBindings(component: string = NEEDS_ANSWER_COMPONENT): NeedsBindingRow[] {
	return [
		{ kind: 'route', selector: 'a#pg-needs-you', label: 'Needs you', component, prop: 'needsYou', factory: 'route', step: NEEDS_ROUTE, port: 'navigate', route: NEEDS_ROUTE, apiRequest: 'local only' },
		field(SECTION_HEADING_COMPONENT, 'h1#ny-title', 'Question title', 'title'),
		field(component, 'p.ny-summary', 'Question', 'question'),
		field(HUB_HOME_CHOICES_COMPONENT, 'ul.ny-answer-grid', 'Answer options', 'options'),
		field(HUB_HOME_CHOICES_COMPONENT, 'div#ny-confirm', 'Confirm warning', 'confirm'),
		{ kind: 'action', selector: 'button.ny-choice', label: 'Submit answer', component: HUB_HOME_CHOICES_COMPONENT, prop: NEEDS_SUBMIT_PROP, factory: NEEDS_FACTORY, step: NEEDS_SUBMIT_STEP, port: NEEDS_SUBMIT_PORT, apiRequest: answerPost }
	];
}

/** List page: composed across SectionHeading and CardFrame; recommended choice only, no picks or forms. */
export function needsListBindings(_component: string = NEEDS_LIST_COMPONENT): NeedsBindingRow[] {
	return [
		{ kind: 'route', selector: 'a#pg-needs-you', label: 'Needs you', component: SECTION_HEADING_COMPONENT, prop: 'needsYou', factory: 'route', step: NEEDS_ROUTE, port: 'navigate', route: NEEDS_ROUTE, apiRequest: 'local only' },
		listField(CARD_FRAME_COMPONENT)
	];
}

const kindOrder = { route: 0, field: 1, action: 2 } as const;
function sorted(rows: readonly NeedsBindingRow[]): NeedsBindingRow[] {
	return [...rows].sort(
		(a, b) =>
			kindOrder[a.kind] - kindOrder[b.kind] ||
			a.prop.localeCompare(b.prop) ||
			a.selector.localeCompare(b.selector)
	);
}

/**
 * Deterministic correction of discovered Needs-you bindings: sample-labelled
 * per-option actions are replaced by the released-flag collection and the
 * single submit action. Non-Needs targets pass through sorted, unchanged.
 */
export function correctNeedsBindings(
	target: string,
	rows: readonly NeedsBindingRow[]
): NeedsBindingRow[] {
	if (isNeedsAnswerTarget(target)) {
		const component =
			rows.find((r) => r.component.includes('AnswerPage'))?.component ?? NEEDS_ANSWER_COMPONENT;
		return sorted(needsAnswerBindings(component));
	}
	if (isNeedsListTarget(target)) {
		const component =
			rows.find((r) => r.component.includes('ListPage'))?.component ?? NEEDS_LIST_COMPONENT;
		return sorted(needsListBindings(component));
	}
	return sorted(rows);
}

export function needsInventory(
	rows: readonly NeedsBindingRow[]
): { kind: NeedsBindingRow['kind']; selector: string; label: string }[] {
	return rows.map(({ kind, selector, label }) => ({ kind, selector, label }));
}

function answerActionIssues(action: NeedsBindingRow): string[] {
	const issues: string[] = [];
	if (action.prop !== NEEDS_SUBMIT_PROP)
		issues.push(
			`Needs-you answer action ${action.prop} is a per-sample handler; every option comes from the released flag collection field options`
		);
	if (action.step !== NEEDS_SUBMIT_STEP || action.port !== NEEDS_SUBMIT_PORT)
		issues.push(
			`Needs-you submit must bind ${NEEDS_FACTORY}.${NEEDS_SUBMIT_STEP} port ${NEEDS_SUBMIT_PORT}; found ${action.factory}.${action.step} port ${action.port}`
		);
	if (action.apiRequest !== answerPost)
		issues.push(
			`Needs-you submit apiRequest must be ${answerPost} (tracker answer API); found ${action.apiRequest ?? '(none)'}`
		);
	return issues;
}

function answerFieldIssue(found: NeedsBindingRow | undefined, name: string): string | null {
	if (!found)
		return `Needs-you answer is missing collection field ${name} derived from released Tracker flag data`;
	if (found.step !== NEEDS_LOAD_ASK_STEP || found.port !== name)
		return `Needs-you field ${name} must bind ${NEEDS_FACTORY}.${NEEDS_LOAD_ASK_STEP} port ${name}; found ${found.factory}.${found.step} port ${found.port}`;
	return found.apiRequest === homeGet
		? null
		: `Needs-you field ${name} apiRequest must be ${homeGet}; found ${found.apiRequest ?? '(none)'}`;
}

function answerIssues(rows: readonly NeedsBindingRow[]): string[] {
	const issues: string[] = [];
	const actions = rows.filter((r) => r.kind === 'action');
	if (actions.length !== 1)
		issues.push(
			`Needs-you answer must bind exactly one submit action (${NEEDS_SUBMIT_PROP}); found ${actions.length}`
		);
	for (const action of actions) issues.push(...answerActionIssues(action));
	for (const name of answerFields) {
		const issue = answerFieldIssue(
			rows.find((r) => r.kind === 'field' && r.prop === name),
			name
		);
		if (issue) issues.push(issue);
	}
	if (!rows.some((r) => r.kind === 'route' && (r.route ?? r.step) === NEEDS_ROUTE))
		issues.push(`Needs-you answer must keep the plain route back to ${NEEDS_ROUTE}`);
	return issues;
}

function listIssues(rows: readonly NeedsBindingRow[]): string[] {
	const issues: string[] = [];
	for (const action of rows.filter((r) => r.kind === 'action'))
		issues.push(
			`Needs-you list tiles show the recommended choice only and must not bind actions; found action ${action.prop}`
		);
	const asks = rows.find((r) => r.kind === 'field' && r.port === 'openAsks');
	if (!asks)
		issues.push('Needs-you list must bind the openAsks collection field from released flag data');
	else if (asks.step !== NEEDS_LOAD_ASKS_STEP || asks.prop !== 'asks')
		issues.push(
			`Needs-you list field must bind ${NEEDS_FACTORY}.${NEEDS_LOAD_ASKS_STEP} prop asks; found ${asks.factory}.${asks.step} prop ${asks.prop}`
		);
	else if (asks.apiRequest !== homeGet)
		issues.push(
			`Needs-you list field apiRequest must be ${homeGet}; found ${asks.apiRequest ?? '(none)'}`
		);
	return issues;
}

/** Fail-closed contract check for Needs-you bindings (empty = compliant). */
export function needsCommandIssues(target: string, rows: readonly NeedsBindingRow[]): string[] {
	if (isNeedsAnswerTarget(target)) return answerIssues(rows);
	if (isNeedsListTarget(target)) return listIssues(rows);
	return [];
}

export { needsAnswerStates, needsListStates } from './uiWiringNeedsStates';

/** Build prompt hook for the shellcommand Run owner (append in buildInstructions). */
export function needsCommandPromptText(): string {
	return [
		'Needs-you generation (released Tracker flag data is the only source of choices; never hard-code option labels or sample questions):',
		`- Fields come from GET ${NEEDS_HOME_PATH} open asks (HomeOpenAsk): title, question, options (2-4 entries of {label, effect, recommended?}) and confirm (deploy, money or secret when present).`,
		'- Answer page: render {#each options as option} tiles in a compact grid (equal columns on desktop and tablet, one per row on phone). Show option.label and option.effect on each tile and a small Recommended badge when option.recommended is true. Stamp the single submitAnswer action once inside the each block (data-action="submitAnswer" onclick={submitAnswer}); the runtime appends the trailing Other tile (write a different answer) to options and opens the free-text modal for it, so do not add a second action or per-option handler.',
		'- When confirm is present show its warning before submitting ({#if confirm} with the confirm value shown); the runtime sends confirmed only after Daniel confirms a deploy, money or secret decision.',
		`- Submit through the single factory step ${NEEDS_SUBMIT_STEP} (NeedsYouAnswerFactory, port ${NEEDS_SUBMIT_PORT}) to ${answerPost} (HomeChatInput kind "answer": text carries the chosen label, option carries the 1-based number). Fields load through ${NEEDS_LOAD_ASK_STEP} from the released ask. The runtime Other modal sends trimmed free text through factory step ${NEEDS_OTHER_STEP} with no option or confirmed fields. Never bind GET /api/tracker-overview or per-sample steps for answers.`,
		'- List tiles (HubNeedsYouListPage) are compact summaries only: ask title and question plus the recommended option label and effect. No buttons, picks, inputs or forms inside list tiles; answering happens in the detail view.'
	].join('\n');
}

/** Prompt text for Needs-you targets only; empty for every other target. */
export function needsPromptForTarget(target: string): string {
	return isNeedsAnswerTarget(target) || isNeedsListTarget(target) ? needsCommandPromptText() : '';
}
