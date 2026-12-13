// @harness-uid u_kw7hf3onif
// Needs-you generation contract. Every choice comes from released Tracker
// flag data (HomeOpenAsk in hubHome.types.ts, mirrored by homePayload.ts):
// 2-4 options {label, effect, recommended?} plus optional confirm
// (deploy|money|secret). Submission is the tracker answer API
// POST /api/hub-home/chat (HomeChatInput kind "answer") through ONE factory
// submit action. Per-sample handlers baked from artboard labels are refused.

export const NEEDS_FACTORY = 'NeedsYouAnswerFactory';
export const NEEDS_SUBMIT_STEP = 'submit-answer';
export const NEEDS_SUBMIT_PORT = 'option';
export const NEEDS_SUBMIT_PROP = 'submitAnswer';
export const NEEDS_LOAD_ASK_STEP = 'load-open-ask';
export const NEEDS_LOAD_ASKS_STEP = 'load-open-asks';
export const NEEDS_ANSWER_PATH = '/api/hub-home/chat';
export const NEEDS_HOME_PATH = '/api/hub-home';
export const NEEDS_ANSWER_COMPONENT = 'packages/hub/src/built/pages/HubNeedsYouAnswerPage.svelte';
export const NEEDS_LIST_COMPONENT = 'packages/hub/src/built/pages/HubNeedsYouListPage.svelte';
export const NEEDS_ROUTE = '/needs-you';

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

function field(
	component: string,
	selector: string,
	label: string,
	prop: string,
	step: string,
	port: string = prop
): NeedsBindingRow {
	return {
		kind: 'field',
		selector,
		label,
		component,
		prop,
		factory: NEEDS_FACTORY,
		step,
		port,
		apiRequest: homeGet
	};
}

/** Answer page: collection fields plus the single submit action. */
export function needsAnswerBindings(component: string = NEEDS_ANSWER_COMPONENT): NeedsBindingRow[] {
	return [
		{
			kind: 'route',
			selector: 'a#pg-needs-you',
			label: 'Needs you',
			component,
			prop: 'needsYou',
			factory: 'route',
			step: NEEDS_ROUTE,
			port: 'navigate',
			route: NEEDS_ROUTE,
			apiRequest: 'local only'
		},
		field(component, 'h1#ny-title', 'Question title', 'title', NEEDS_LOAD_ASK_STEP),
		field(component, 'p.ny-summary', 'Question', 'question', NEEDS_LOAD_ASK_STEP),
		field(component, 'ul.ny-answer-grid', 'Answer options', 'options', NEEDS_LOAD_ASK_STEP),
		field(component, 'div#ny-confirm', 'Confirm warning', 'confirm', NEEDS_LOAD_ASK_STEP),
		{
			kind: 'action',
			selector: 'button.ny-choice',
			label: 'Submit answer',
			component,
			prop: NEEDS_SUBMIT_PROP,
			factory: NEEDS_FACTORY,
			step: NEEDS_SUBMIT_STEP,
			port: NEEDS_SUBMIT_PORT,
			apiRequest: answerPost
		}
	];
}

/** List page: tiles show the recommended choice only; no picks, no forms. */
export function needsListBindings(component: string = NEEDS_LIST_COMPONENT): NeedsBindingRow[] {
	return [
		field(component, 'section#ny-list', 'Open asks', 'asks', NEEDS_LOAD_ASKS_STEP, 'openAsks')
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

/** Fail-closed contract check for Needs-you bindings (empty = compliant). */
export function needsCommandIssues(target: string, rows: readonly NeedsBindingRow[]): string[] {
	const issues: string[] = [];
	if (isNeedsAnswerTarget(target)) {
		const actions = rows.filter((r) => r.kind === 'action');
		if (actions.length !== 1)
			issues.push(
				`Needs-you answer must bind exactly one submit action (${NEEDS_SUBMIT_PROP}); found ${actions.length}`
			);
		for (const action of actions) {
			if (action.prop !== NEEDS_SUBMIT_PROP)
				issues.push(
					`Needs-you answer action ${action.prop} is a per-sample handler; every option comes from the released flag collection field options`
				);
			if (action.apiRequest !== answerPost)
				issues.push(
					`Needs-you submit apiRequest must be ${answerPost} (tracker answer API); found ${action.apiRequest ?? '(none)'}`
				);
		}
		for (const name of answerFields) {
			const found = rows.find((r) => r.kind === 'field' && r.prop === name);
			if (!found)
				issues.push(
					`Needs-you answer is missing collection field ${name} derived from released Tracker flag data`
				);
			else if (found.apiRequest !== homeGet)
				issues.push(
					`Needs-you field ${name} apiRequest must be ${homeGet}; found ${found.apiRequest ?? '(none)'}`
				);
		}
		if (!rows.some((r) => r.kind === 'route' && (r.route ?? r.step) === NEEDS_ROUTE))
			issues.push(`Needs-you answer must keep the plain route back to ${NEEDS_ROUTE}`);
	}
	if (isNeedsListTarget(target)) {
		for (const action of rows.filter((r) => r.kind === 'action'))
			issues.push(
				`Needs-you list tiles show the recommended choice only and must not bind actions; found action ${action.prop}`
			);
		const asks = rows.find((r) => r.kind === 'field' && r.port === 'openAsks');
		if (!asks)
			issues.push('Needs-you list must bind the openAsks collection field from released flag data');
		else if (asks.apiRequest !== homeGet)
			issues.push(
				`Needs-you list field apiRequest must be ${homeGet}; found ${asks.apiRequest ?? '(none)'}`
			);
	}
	return issues;
}

export function needsAnswerStates(): { name: string; when: string; shows: string }[] {
	return [
		{
			name: 'populated',
			when: 'Open ask loaded with title, question and 2 to 4 options',
			shows:
				'Title, question and options grid; Recommended badge on the recommended tile; confirm warning when confirm is present'
		},
		{
			name: 'loading',
			when: 'Open ask is being fetched',
			shows: 'Loading placeholder with choices disabled'
		},
		{
			name: 'empty',
			when: 'Loaded with no open ask',
			shows: 'Empty message and the back link to /needs-you only'
		},
		{
			name: 'error',
			when: 'Load or submission fails',
			shows: 'Error message with retry; entered Other text retained'
		},
		{
			name: 'disabled',
			when: 'Submission pending',
			shows: 'Choice tiles disabled while the answer sends'
		},
		{
			name: 'offline',
			when: 'Network unavailable at submit time',
			shows: 'Offline error; selection and Other text retained for retry'
		},
		{
			name: 'pending approval',
			when: 'Answer tapped but not yet recorded',
			shows: 'Sending announcement; tiles disabled until the receipt settles'
		},
		{
			name: 'other-selected',
			when: 'Other tile tapped',
			shows: 'Free-text modal asks for a different answer before submission'
		}
	];
}

export function needsListStates(): (
	| { name: string; when: string; shows: string }
	| { name: string; notApplicable: string }
)[] {
	return [
		{
			name: 'populated',
			when: 'Open asks loaded',
			shows: 'Compact tiles with title, question and the recommended choice only; no picks or forms'
		},
		{ name: 'loading', when: 'Open asks are being fetched', shows: 'Loading placeholder tiles' },
		{
			name: 'empty',
			when: 'Loaded with no open asks',
			shows: 'Empty message; nothing needs Daniel'
		},
		{ name: 'error', when: 'Load fails', shows: 'Error message with retry' },
		{
			name: 'disabled',
			when: 'Refresh pending',
			shows: 'Tiles shown quiet while the list refreshes'
		},
		{ name: 'offline', when: 'Network unavailable', shows: 'Offline error with retry' },
		{
			name: 'pending approval',
			notApplicable: 'List tiles never submit; answers are sent from the detail view'
		}
	];
}

/** Build prompt hook for the shellcommand Run owner (append in buildInstructions). */
export function needsCommandPromptText(): string {
	return [
		'Needs-you generation (released Tracker flag data is the only source of choices; never hard-code option labels or sample questions):',
		`- Fields come from GET ${NEEDS_HOME_PATH} open asks (HomeOpenAsk): title, question, options (2-4 entries of {label, effect, recommended?}) and confirm (deploy, money or secret when present).`,
		'- Answer page: render {#each options as option} tiles in a compact grid (equal columns on desktop and tablet, one per row on phone). Show option.label and option.effect on each tile and a small Recommended badge when option.recommended is true. Stamp the single submitAnswer action once inside the each block (data-action="submitAnswer" onclick={submitAnswer}); the runtime appends the trailing Other tile (write a different answer) to options and opens the free-text modal for it, so do not add a second action or per-option handler.',
		'- When confirm is present show its warning before submitting ({#if confirm} with the confirm value shown); the runtime sends confirmed only after Daniel confirms a deploy, money or secret decision.',
		`- Submit through the single factory step to ${answerPost} (HomeChatInput kind "answer": text carries the chosen label or the Other text, option carries the 1-based number). Never bind GET /api/tracker-overview or per-sample steps for answers.`,
		'- List tiles (HubNeedsYouListPage) are compact summaries only: ask title and question plus the recommended option label and effect. No buttons, picks, inputs or forms inside list tiles; answering happens in the detail view.'
	].join('\n');
}
