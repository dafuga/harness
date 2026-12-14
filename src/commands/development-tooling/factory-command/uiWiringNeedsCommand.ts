// @harness-uid u_kw7hf3onif
// Needs-you generation contract: choices come from verified ReadOpenAsks
// (GET /api/needs-you, asks: 2-4 options {label, effect, recommended?}
// + optional confirm deploy|money|secret). Submission uses verified SubmitAnswer
// (POST /api/hub-home/chat: ask, choice {option, confirmed?} or {text}, answerId);
// fixture-specific and per-sample handlers are refused.

export const NEEDS_READ_FACTORY = 'ReadOpenAsks';
export const NEEDS_READ_STEP = 'read-open-asks';
export const NEEDS_READ_PORT = 'asks';
export const NEEDS_SUBMIT_FACTORY = 'SubmitAnswer';
export const NEEDS_SUBMIT_STEP = 'submit-answer';
export const NEEDS_SUBMIT_PORT = 'choice';
export const NEEDS_SUBMIT_PROP = 'submitAnswer';
export const NEEDS_ANSWER_PATH = '/api/hub-home/chat';
export const NEEDS_HOME_PATH = '/api/needs-you';
export const NEEDS_ANSWER_COMPONENT = 'packages/hub/src/built/pages/HubNeedsYouAnswerPage.svelte';
export const NEEDS_LIST_COMPONENT = 'packages/hub/src/built/pages/HubNeedsYouListPage.svelte';
export const NEEDS_OPTION_CHOICE_COMPONENT = 'src/components/OptionChoice.svelte';
export const NEEDS_ROUTE = '/needs-you';
const PAGE_HEADING_COMPONENT =
	'packages/reports/src/built/components/PageHeading.svelte';
const ASK_ANSWER_FORM_COMPONENT =
	'packages/reports/src/built/components/AskAnswerForm.svelte';
const ASK_CARD_COMPONENT =
	'packages/reports/src/built/components/AskCard.svelte';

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
const optionChoiceFields = ['options', 'confirm'] as const;

export function isNeedsAnswerTarget(target: string): boolean {
	return /(NeedsYouAnswer|HubNeedsYouAnswerPage)/.test(target) && !/List/.test(target);
}
export function isNeedsListTarget(target: string): boolean {
	return /(NeedsYouList|HubNeedsYouListPage)/.test(target);
}
export function isOptionChoiceTarget(target: string): boolean {
	return /(?:^|\/)(?:Hub)?OptionChoice(?:Component)?(?:\.svelte)?$/.test(target.trim());
}
export function isNeedsTarget(target: string): boolean {
	return isNeedsAnswerTarget(target) || isNeedsListTarget(target) || isOptionChoiceTarget(target);
}

function readField(component: string, selector: string, label: string, prop: string): NeedsBindingRow {
	return { kind: 'field', selector, label, component, prop, factory: NEEDS_READ_FACTORY, step: NEEDS_READ_STEP, port: NEEDS_READ_PORT, apiRequest: homeGet };
}

function submitAction(component: string): NeedsBindingRow {
	return { kind: 'action', selector: 'button#pg-submit-answer', label: 'Submit answer', component, prop: NEEDS_SUBMIT_PROP, factory: NEEDS_SUBMIT_FACTORY, step: NEEDS_SUBMIT_STEP, port: NEEDS_SUBMIT_PORT, apiRequest: answerPost };
}

const routeRow = (component: string): NeedsBindingRow => ({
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
});

/** Answer page: page owns ask + sampleMode + submitAnswer and passes fields to PageHeading and AskAnswerForm. */
export function needsAnswerBindings(component: string = NEEDS_ANSWER_COMPONENT): NeedsBindingRow[] {
	return [
		routeRow(component),
		readField(component, 'main', 'Open ask', 'ask'),
		{
			kind: 'field',
			selector: 'main .ny-card, main',
			label: 'Sample mode flag',
			component,
			prop: 'sampleMode',
			factory: 'ui-local',
			step: 'sampleMode',
			port: 'sampleMode',
			apiRequest: 'local only'
		},
		readField(PAGE_HEADING_COMPONENT, 'main h1, h1#ny-title, h1', 'Question title', 'title'),
		readField(ASK_ANSWER_FORM_COMPONENT, 'p.ask-question, p.ny-summary', 'Question', 'question'),
		readField(ASK_ANSWER_FORM_COMPONENT, 'ul.ask-options, ul.ny-answer-grid, [role="radio"], button[data-action="selectOther"], textarea#ny-free-text', 'Answer options', 'options'),
		readField(ASK_ANSWER_FORM_COMPONENT, 'div#ny-confirm, .ask-confirm, button[data-action="confirmSubmit"]', 'Confirm warning', 'confirm'),
		submitAction(component)
	];
}

function listLocal(prop: 'selectOption' | 'cancelConfirm', label: string): NeedsBindingRow {
	return { kind: 'action', selector: prop === 'selectOption' ? 'button.ask-option' : 'button[data-action="cancelConfirm"]', label,
		component: ASK_CARD_COMPONENT, prop, factory: 'ui-local', step: prop, port: prop, apiRequest: 'local only' };
}

/** List page: page owns asks[] and passes each ask to AskCard (linking to /needs-you/:itemId; never a form). */
export function needsListBindings(component: string = NEEDS_LIST_COMPONENT): NeedsBindingRow[] {
	return [
		{
			kind: 'field',
			selector: 'main h1, h1#ny-title, h1',
			label: 'Title',
			component: PAGE_HEADING_COMPONENT,
			prop: 'title',
			factory: 'ui-local',
			step: 'title',
			port: 'title',
			apiRequest: 'local only'
		},
		readField(component, 'main ul.asks-list, section#ny-list', 'Open asks', 'asks'),
		listLocal('selectOption', 'Choose an option'),
		listLocal('cancelConfirm', 'Cancel'),
		{ ...submitAction(ASK_CARD_COMPONENT), selector: 'main ul.asks-list button[data-action="confirmSubmit"]', label: 'Confirm' },
		readField(ASK_CARD_COMPONENT, 'main ul.asks-list > li:first-child', 'Open ask card', 'ask'),
		{
			kind: 'route',
			selector: 'main ul.asks-list a.ask-card-link',
			label: 'Other reply',
			component,
			prop: 'openAsk',
			factory: 'route',
			step: '/needs-you/:itemId',
			port: 'navigate',
			route: '/needs-you/:itemId',
			apiRequest: 'local only'
		}
	];
}

/** Standalone OptionChoice component: options, optional confirm warning and one SubmitAnswer action. */
export function needsOptionChoiceBindings(component: string = NEEDS_OPTION_CHOICE_COMPONENT): NeedsBindingRow[] {
	return [
		readField(component, 'ul.ny-answer-grid', 'Answer options', 'options'),
		readField(component, 'div#ny-confirm', 'Confirm warning', 'confirm'),
		submitAction(component)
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

/** Deterministic correction of discovered Needs-you and OptionChoice bindings. */
export function correctNeedsBindings(target: string, rows: readonly NeedsBindingRow[]): NeedsBindingRow[] {
	if (isNeedsAnswerTarget(target)) {
		const component = rows.find((r) => r.component.includes('AnswerPage'))?.component ?? NEEDS_ANSWER_COMPONENT;
		return sorted(needsAnswerBindings(component));
	}
	if (isNeedsListTarget(target)) {
		const component = rows.find((r) => r.component.includes('ListPage'))?.component ?? NEEDS_LIST_COMPONENT;
		return sorted(needsListBindings(component));
	}
	if (isOptionChoiceTarget(target)) {
		const component =
			rows.find((r) => /OptionChoice|HubHomeChoices/.test(r.component))?.component ?? NEEDS_OPTION_CHOICE_COMPONENT;
		return sorted(needsOptionChoiceBindings(component));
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
		issues.push(`Needs-you answer action ${action.prop} is a per-sample handler; every option comes from the released flag collection field options`);
	if (action.factory !== NEEDS_SUBMIT_FACTORY || action.step !== NEEDS_SUBMIT_STEP || action.port !== NEEDS_SUBMIT_PORT)
		issues.push(`Needs-you submit must bind ${NEEDS_SUBMIT_FACTORY}.${NEEDS_SUBMIT_STEP} port ${NEEDS_SUBMIT_PORT}; found ${action.factory}.${action.step} port ${action.port}`);
	if (action.apiRequest !== answerPost)
		issues.push(`Needs-you submit apiRequest must be ${answerPost} (tracker answer API); found ${action.apiRequest ?? '(none)'}`);
	return issues;
}

function readFieldIssue(found: NeedsBindingRow | undefined, name: string): string | null {
	if (!found) return `Needs-you answer is missing collection field ${name} derived from released Tracker flag data`;
	if (found.factory !== NEEDS_READ_FACTORY || found.step !== NEEDS_READ_STEP || found.port !== NEEDS_READ_PORT)
		return `Needs-you field ${name} must bind ${NEEDS_READ_FACTORY}.${NEEDS_READ_STEP} port ${NEEDS_READ_PORT}; found ${found.factory}.${found.step} port ${found.port}`;
	return found.apiRequest === homeGet
		? null
		: `Needs-you field ${name} apiRequest must be ${homeGet}; found ${found.apiRequest ?? '(none)'}`;
}

function checkChoiceBindings(
	rows: readonly NeedsBindingRow[],
	requiredFields: readonly string[],
	requireRoute: boolean
): string[] {
	const issues: string[] = [];
	const actions = rows.filter((r) => r.kind === 'action');
	if (actions.length !== 1)
		issues.push(`Needs-you answer must bind exactly one submit action (${NEEDS_SUBMIT_PROP}); found ${actions.length}`);
	for (const action of actions) issues.push(...answerActionIssues(action));
	for (const name of requiredFields) {
		const issue = readFieldIssue(rows.find((r) => r.kind === 'field' && r.prop === name), name);
		if (issue) issues.push(issue);
	}
	if (!requireRoute) {
		for (const route of rows.filter((r) => r.kind === 'route'))
			issues.push(`OptionChoice component must not bind route ${route.route ?? route.step}`);
		for (const extra of rows.filter((r) => r.kind === 'field' && !requiredFields.includes(r.prop)))
			issues.push(`OptionChoice field ${extra.prop} is a fixture-specific field; bind options and confirm from ${NEEDS_READ_FACTORY}.${NEEDS_READ_STEP}`);
	} else if (!rows.some((r) => r.kind === 'route' && (r.route ?? r.step) === NEEDS_ROUTE)) {
		issues.push(`Needs-you answer must keep the plain route back to ${NEEDS_ROUTE}`);
	}
	return issues;
}

function listIssues(rows: readonly NeedsBindingRow[]): string[] {
	const issues: string[] = [];
	const actions = rows.filter((r) => r.kind === 'action' && r.factory !== 'ui-local');
	const local = rows.filter((r) => r.kind === 'action' && r.factory === 'ui-local');
	if (local.length !== 2 || !['selectOption', 'cancelConfirm'].every(prop =>
		local.some(r => r.prop === prop && r.component === ASK_CARD_COMPONENT && r.apiRequest === 'local only')))
		issues.push('Needs-you list tiles must not bind actions locally except selection and cancellation');
	if (actions.length !== 1 || actions[0].label !== 'Confirm')
		issues.push('Needs-you list tiles must not bind actions other than one Confirm submission');
	for (const action of actions) issues.push(...answerActionIssues(action));
	const links = rows.filter((r) => r.kind === 'route');
	if (links.length !== 1 || links[0].label !== 'Other reply' || links[0].route !== '/needs-you/:itemId')
		issues.push('Only Other reply may open the answer page');
	const asks = rows.find((r) => r.kind === 'field' && (r.prop === 'asks' || r.prop === 'ask'));
	if (!asks) issues.push('Needs-you list must bind the asks collection field from released flag data');
	else if (asks.factory !== NEEDS_READ_FACTORY || asks.step !== NEEDS_READ_STEP || asks.port !== NEEDS_READ_PORT)
		issues.push(`Needs-you list field must bind ${NEEDS_READ_FACTORY}.${NEEDS_READ_STEP} port ${NEEDS_READ_PORT}; found ${asks.factory}.${asks.step} port ${asks.port}`);
	else if (asks.apiRequest !== homeGet)
		issues.push(`Needs-you list field apiRequest must be ${homeGet}; found ${asks.apiRequest ?? '(none)'}`);
	return issues;
}

/** Fail-closed contract check for Needs-you and OptionChoice bindings (empty = compliant). */
export function needsCommandIssues(target: string, rows: readonly NeedsBindingRow[]): string[] {
	if (isNeedsAnswerTarget(target)) return checkChoiceBindings(rows, answerFields, true);
	if (isOptionChoiceTarget(target)) return checkChoiceBindings(rows, optionChoiceFields, false);
	if (isNeedsListTarget(target)) return listIssues(rows);
	return [];
}

export {
	needsAnswerStates,
	needsCommandPromptText,
	needsListStates,
	needsOptionChoiceStates
} from './uiWiringNeedsStates';
import { needsCommandPromptText } from './uiWiringNeedsStates';

/** Prompt text for Needs-you and OptionChoice targets only; empty for every other target. */
export function needsPromptForTarget(target: string): string {
	return isNeedsTarget(target) ? needsCommandPromptText() : '';
}
