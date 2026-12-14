import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import { typedCatalogue } from '../src/commands/development-tooling/factory-command/uiWiringTypedBind';
import { wiringTypedIssue } from '../src/commands/development-tooling/factory-command/uiWiringNeedsTyped';
import {
	NEEDS_ANSWER_COMPONENT,
	NEEDS_ANSWER_PATH,
	NEEDS_HOME_PATH,
	NEEDS_LIST_COMPONENT,
	NEEDS_OPTION_CHOICE_COMPONENT,
	NEEDS_READ_FACTORY,
	NEEDS_READ_PORT,
	NEEDS_READ_STEP,
	NEEDS_SUBMIT_FACTORY,
	NEEDS_SUBMIT_PORT,
	NEEDS_SUBMIT_STEP,
	correctNeedsBindings,
	isNeedsAnswerTarget,
	isNeedsListTarget,
	isOptionChoiceTarget,
	needsAnswerBindings,
	needsAnswerStates,
	needsCommandIssues,
	needsCommandPromptText,
	needsInventory,
	needsListBindings,
	needsListStates,
	needsOptionChoiceBindings,
	needsOptionChoiceStates,
	type NeedsBindingRow
} from '../src/commands/development-tooling/factory-command/uiWiringNeedsCommand';
import { withTempRepo } from './support/temporary';

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), '..');
// The defective singleowner wiring: one hard-coded action per sample label.
const wrongAnswerRows: NeedsBindingRow[] = [
	{
		kind: 'route',
		selector: 'a#pg-needs-you',
		label: 'Needs you',
		component: NEEDS_ANSWER_COMPONENT,
		prop: 'needsYou',
		factory: 'route',
		step: '/needs-you',
		port: 'navigate',
		route: '/needs-you',
		apiRequest: 'local only'
	},
	{
		kind: 'action',
		selector: 'button#pg-approve-recommended-use-this-lay',
		label: 'Approve Recommended Use this layout on remaining pages.',
		component: NEEDS_ANSWER_COMPONENT,
		prop: 'approveRecommendedUseThisLayoutOnRemainingPages',
		factory: 'NeedsYouAnswerFactory',
		step: 'handle-approve-recommended-use-this-layout-on-remaining-pages',
		port: 'authorizedResponseData',
		apiRequest: 'GET /api/tracker-overview'
	},
	{
		kind: 'action',
		selector: 'button#pg-revise-request-changes-before-we',
		label: 'Revise Request changes before we continue.',
		component: NEEDS_ANSWER_COMPONENT,
		prop: 'reviseRequestChangesBeforeWeContinue',
		factory: 'NeedsYouAnswerFactory',
		step: 'handle-revise-request-changes-before-we-continue',
		port: 'authorizedResponseData',
		apiRequest: 'GET /api/tracker-overview'
	},
	{
		kind: 'action',
		selector: 'button#pg-other-give-a-different-answer',
		label: 'Other… Give a different answer.',
		component: NEEDS_ANSWER_COMPONENT,
		prop: 'otherGiveADifferentAnswer',
		factory: 'NeedsYouAnswerFactory',
		step: 'handle-other-give-adifferent-answer',
		port: 'differentAnswer',
		apiRequest: 'GET /api/tracker-overview'
	}
];
const PAGE_HEADING_COMPONENT =
	'packages/reports/src/built/components/PageHeading.svelte';
const HUB_HOME_CHOICES_COMPONENT =
	'packages/reports/src/components/projects-sessions/hub-home/HubHomeChoices.svelte';
const wave = (files: { path: string; content: string }[]) => JSON.stringify({ files });
const headingAnswerSource = [
	'<script lang="ts">',
	"import type { PageHeadingProps } from './PageHeading.types';",
	'let {title}: PageHeadingProps = $props();',
	'</script>',
	'<h1 data-field="title">{title}</h1>'
].join('\n');
const choicesSource = [
	'<script lang="ts">',
	"import type { HubHomeChoicesProps } from './HubHomeChoices.types';",
	'let {options,confirm,submitAnswer}: HubHomeChoicesProps = $props();',
	'</script>',
	'{#if confirm}<p data-field="confirm">{confirm}</p>{/if}',
	'<ul data-field="options">{#each options as option}<li><button type="button" data-action="submitAnswer" onclick={submitAnswer}>{option.label}</button></li>{/each}</ul>'
].join('\n');
const answerSource = [
	'<script lang="ts">',
	"import type { HubNeedsYouAnswerPageProps } from './HubNeedsYouAnswerPage.types';",
	'let {question}: HubNeedsYouAnswerPageProps = $props();',
	'</script>',
	'<main>',
	'<a href="/needs-you">Needs you</a>',
	'<p data-field="question">{question}</p>',
	'</main>'
].join('\n');
const listHeadingSource = [
	'<script lang="ts">',
	"import type { PageHeadingProps } from './PageHeading.types';",
	'let {}: PageHeadingProps = $props();',
	'</script>',
	'<a href="/needs-you">Needs you</a>'
].join('\n');
const listSource = [
	'<script lang="ts">',
	"import type { HubNeedsYouListPageProps } from './HubNeedsYouListPage.types';",
	'let {asks, submitAnswer}: HubNeedsYouListPageProps = $props();',
	'</script>',
	'<main class="ny"><section data-field="asks">{#each asks as ask}<article><h2>{ask.title}</h2><button data-action="confirmSubmit" onclick={() => submitAnswer(ask)}>Confirm</button></article>{/each}</section></main>'
].join('\n');

test('correction collapses per-sample actions into ReadOpenAsks fields and one SubmitAnswer action', () => {
	const corrected = correctNeedsBindings('HubNeedsYouAnswerPage', wrongAnswerRows);
	const actions = corrected.filter((b) => b.kind === 'action');
	const fields = corrected.filter((b) => b.kind === 'field');
	expect(actions.map((b) => b.prop)).toEqual(['submitAnswer']);
	expect(actions[0]).toMatchObject({
		factory: NEEDS_SUBMIT_FACTORY,
		step: NEEDS_SUBMIT_STEP,
		port: NEEDS_SUBMIT_PORT,
		apiRequest: 'POST ' + NEEDS_ANSWER_PATH
	});
	expect(fields.map((b) => b.prop).sort()).toEqual(['ask', 'confirm', 'options', 'question', 'sampleMode', 'title']);
	for (const field of fields.filter((f) => f.prop !== 'sampleMode'))
		expect(field).toMatchObject({
			factory: NEEDS_READ_FACTORY,
			step: NEEDS_READ_STEP,
			port: NEEDS_READ_PORT,
			apiRequest: 'GET ' + NEEDS_HOME_PATH
		});
	expect(fields.find((f) => f.prop === 'sampleMode')).toMatchObject({
		factory: 'ui-local',
		apiRequest: 'local only'
	});
	expect(corrected.some((b) => b.kind === 'route' && b.route === '/needs-you')).toBe(true);
	expect(needsCommandIssues('HubNeedsYouAnswerPage', corrected)).toEqual([]);
	// Deterministic: shuffled input and repeated calls give identical output.
	expect(correctNeedsBindings('HubNeedsYouAnswerPage', [...wrongAnswerRows].reverse())).toEqual(
		corrected
	);
	expect(correctNeedsBindings('HubNeedsYouAnswerPage', wrongAnswerRows)).toEqual(corrected);
	expect(correctNeedsBindings('HubNeedsYouAnswerPage', needsAnswerBindings())).toEqual(corrected);
});

test('OptionChoice component collapses fixture-specific props into ReadOpenAsks and SubmitAnswer', () => {
	const wrongOptionChoiceRows: NeedsBindingRow[] = [
		{
			kind: 'action',
			selector: 'input#oc-choice-deploy',
			label: 'input#oc-choice-deploy',
			component: NEEDS_OPTION_CHOICE_COMPONENT,
			prop: 'inputOcChoiceDeploy',
			factory: 'OptionChoiceFactory',
			step: 'handle-input-oc-choice-deploy',
			port: 'inputOcChoiceDeploy',
			apiRequest: 'local only'
		},
		{
			kind: 'field',
			selector: 'input#oc-choice-deploy',
			label: 'input#oc-choice-deploy',
			component: NEEDS_OPTION_CHOICE_COMPONENT,
			prop: 'inputOcChoiceDeploy2',
			factory: 'OptionChoiceFactory',
			step: 'load-input-oc-choice-deploy2',
			port: 'inputOcChoiceDeploy2',
			apiRequest: 'local only'
		},
		{
			kind: 'action',
			selector: 'button.oc-primary',
			label: 'button.oc-primary',
			component: NEEDS_OPTION_CHOICE_COMPONENT,
			prop: 'buttonOcPrimary',
			factory: 'OptionChoiceFactory',
			step: 'handle-button-oc-primary',
			port: 'buttonOcPrimary',
			apiRequest: 'local only'
		}
	];
	const corrected = correctNeedsBindings('OptionChoice', wrongOptionChoiceRows);
	expect(corrected.filter((b) => b.kind === 'route')).toEqual([]);
	expect(corrected.filter((b) => b.kind === 'field').map((b) => b.prop).sort()).toEqual([
		'confirm',
		'options'
	]);
	expect(corrected.filter((b) => b.kind === 'action')).toEqual([
		expect.objectContaining({
			component: NEEDS_OPTION_CHOICE_COMPONENT,
			prop: 'submitAnswer',
			factory: NEEDS_SUBMIT_FACTORY,
			step: NEEDS_SUBMIT_STEP,
			port: NEEDS_SUBMIT_PORT,
			apiRequest: 'POST ' + NEEDS_ANSWER_PATH
		})
	]);
	expect(needsCommandIssues('OptionChoice', corrected)).toEqual([]);
	const issues = needsCommandIssues('OptionChoice', wrongOptionChoiceRows).join('\n');
	expect(issues).toMatch(/exactly one submit action/);
	expect(issues).toMatch(/per-sample/);
	expect(issues).toMatch(/fixture-specific field/);
	expect(issues).toMatch(/SubmitAnswer\.submit-answer port choice/);
});

test('fail-closed issues reject legacy NeedsYouAnswerFactory, per-sample handlers, wrong endpoints and list picks', () => {
	const issues = needsCommandIssues('HubNeedsYouAnswerPage', wrongAnswerRows).join('\n');
	expect(issues).toMatch(/exactly one submit action/);
	expect(issues).toMatch(/per-sample/);
	expect(issues).toMatch(/POST \/api\/hub-home\/chat/);
	const legacyFactoryRows = needsAnswerBindings().map((b) =>
		b.kind === 'route'
			? b
			: b.kind === 'action'
				? { ...b, factory: 'NeedsYouAnswerFactory', port: 'option' }
				: { ...b, factory: 'NeedsYouAnswerFactory', step: 'load-open-ask', port: b.prop }
	);
	const legacyIssues = needsCommandIssues('HubNeedsYouAnswerPage', legacyFactoryRows).join('\n');
	expect(legacyIssues).toMatch(/SubmitAnswer\.submit-answer port choice/);
	expect(legacyIssues).toMatch(/ReadOpenAsks\.read-open-asks port asks/);
	const wrongApi = needsAnswerBindings().map((b) =>
		b.kind === 'action' ? { ...b, apiRequest: 'GET /api/tracker-overview' } : b
	);
	expect(needsCommandIssues('HubNeedsYouAnswerPage', wrongApi).join('\n')).toMatch(
		/POST \/api\/hub-home\/chat/
	);
	const listWithPick: NeedsBindingRow[] = [
		...needsListBindings(),
		{
			kind: 'action',
			selector: 'button.ny-pick',
			label: 'Pick recommended',
			component: NEEDS_LIST_COMPONENT,
			prop: 'submitAnswer',
			factory: NEEDS_SUBMIT_FACTORY,
			step: NEEDS_SUBMIT_STEP,
			port: NEEDS_SUBMIT_PORT,
			apiRequest: 'POST ' + NEEDS_ANSWER_PATH
		}
	];
	expect(needsCommandIssues('HubNeedsYouListPage', listWithPick).join('\n')).toMatch(
		/list tiles[\s\S]*must not bind actions/
	);
	expect(needsCommandIssues('HubNeedsYouListPage', needsListBindings())).toEqual([]);
});

test('corrected answer, list and OptionChoice plans pass planUi and the strict source validator', () => {
	withTempRepo((repo) => {
		const answer = needsAnswerBindings();
		const answerPlan = planUi(repo.root, 'HubNeedsYouAnswerPage', needsInventory(answer), {
			bindings: answer,
			states: needsAnswerStates()
		});
		expect(answerPlan.issues).toEqual([]);
		expect(answerPlan.bindings.map((b) => b.prop)).toContain('submitAnswer');
		expect(
			verifyUi(
				answerPlan,
				wave([
					{ path: PAGE_HEADING_COMPONENT, content: headingAnswerSource },
					{ path: HUB_HOME_CHOICES_COMPONENT, content: choicesSource },
					{ path: NEEDS_ANSWER_COMPONENT, content: answerSource }
				])
			)
		).toEqual([]);
		const list = needsListBindings();
		const listPlan = planUi(repo.root, 'HubNeedsYouListPage', needsInventory(list), {
			bindings: list,
			states: needsListStates()
		});
		expect(listPlan.issues).toEqual([]);
		expect(listPlan.bindings.filter((b) => b.kind === 'action' && b.factory !== 'ui-local')).toMatchObject([{ prop: 'submitAnswer' }]);
		expect(
			verifyUi(
				listPlan,
				wave([
					{ path: PAGE_HEADING_COMPONENT, content: listHeadingSource },
					{ path: NEEDS_LIST_COMPONENT, content: listSource }
				])
			)
		).toEqual([]);
		const optionChoice = needsOptionChoiceBindings();
		const optionPlan = planUi(repo.root, 'OptionChoice', needsInventory(optionChoice), {
			bindings: optionChoice,
			states: needsOptionChoiceStates()
		});
		expect(optionPlan.issues).toEqual([]);
		expect(
			verifyUi(optionPlan, wave([{ path: NEEDS_OPTION_CHOICE_COMPONENT, content: choicesSource }]))
		).toEqual([]);
	});
});

test('every corrected row is proved by the real Hub typed catalogue', () => {
	const typed = typedCatalogue(repoRoot);
	expect(typed).not.toBeNull();
	if (!typed || 'error' in typed) throw new Error('typed catalogue unresolved');
	for (const row of [
		...needsAnswerBindings(),
		...needsListBindings(),
		...needsOptionChoiceBindings()
	]) {
		if (row.kind === 'route') continue;
		expect(wiringTypedIssue(repoRoot, typed.catalogue, row, true), row.prop).toBeNull();
	}
});

test('prompt hook pins ReadOpenAsks, SubmitAnswer, confirm warning and OptionChoice rule', () => {
	const text = needsCommandPromptText();
	for (const needle of [
		NEEDS_READ_FACTORY,
		NEEDS_SUBMIT_FACTORY,
		NEEDS_ANSWER_PATH,
		'needsAnswerClient.ts',
		'answerId',
		'{option, confirmed?}',
		'{text}',
		'Recommended',
		'deploy',
		'money',
		'secret',
		'{#each options',
		'OptionChoice',
		'list tiles'
	])
		expect(text).toContain(needle);
	expect(isNeedsAnswerTarget('NeedsYouAnswer')).toBe(true);
	expect(isNeedsAnswerTarget('HubNeedsYouAnswerPage')).toBe(true);
	expect(isNeedsListTarget('HubNeedsYouListPage')).toBe(true);
	expect(isNeedsListTarget('HubNeedsYouAnswerPage')).toBe(false);
	expect(isOptionChoiceTarget('OptionChoice')).toBe(true);
	expect(isOptionChoiceTarget('HubNeedsYouAnswerPage')).toBe(false);
});

test('replaced built page skips stale prop check while reused catalog components keep it', () => {
	const typed = typedCatalogue(repoRoot);
	expect(typed).not.toBeNull();
	if (!typed || 'error' in typed) throw new Error('typed catalogue unresolved');
	const homeRow = {
		kind: 'field' as const,
		prop: 'needsYouCount',
		port: 'asks',
		component: 'packages/reports/src/built/pages/HubHomePage.svelte',
		factory: 'ReadOpenAsks',
		step: 'read-open-asks',
		apiRequest: 'GET /api/needs-you'
	};
	expect(wiringTypedIssue(repoRoot, typed.catalogue, homeRow, false, 'HubHomePage')).toBeNull();
	const catalogRow = {
		kind: 'field' as const,
		prop: 'bogusPropNotDeclared',
		port: 'asks',
		component: 'packages/reports/src/built/components/HubPagesShell.svelte',
		factory: 'ReadOpenAsks',
		step: 'read-open-asks',
		apiRequest: 'GET /api/needs-you'
	};
	expect(wiringTypedIssue(repoRoot, typed.catalogue, catalogRow, false, 'HubHomePage')).toContain(
		'is not declared by existing component'
	);
});

test('componentPropTypes parses inline $props() type literals on existing catalog components', async () => {
	const { componentPropTypes } = await import(
		'../src/commands/development-tooling/factory-command/uiWiringTypedBind'
	);
	const cardProps = componentPropTypes(
		repoRoot,
		'packages/reports/src/built/components/shared-primitives/CardFrame.svelte'
	);
	expect(cardProps).not.toBeNull();
	expect([...(cardProps?.keys() ?? [])].sort()).toEqual(['count', 'heading', 'rows']);
	const headingProps = componentPropTypes(
		repoRoot,
		'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte'
	);
	expect(headingProps).not.toBeNull();
	expect([...(headingProps?.keys() ?? [])].sort()).toEqual(['groups', 'title']);
});

test('inline choices expose only a named confirmation action and an Other reply link', () => {
	const rows = needsListBindings();
	expect(rows.filter(row => row.factory === 'ui-local' && row.kind === 'action').map(row => row.prop)).toEqual(['selectOption','cancelConfirm']);
	expect(rows.filter(row => row.kind === 'action' && row.factory !== 'ui-local')).toMatchObject([
		{ prop: 'submitAnswer', factory: 'SubmitAnswer', label: 'Confirm' }
	]);
	expect(rows.filter(row => row.kind === 'route')).toMatchObject([
		{ label: 'Other reply', route: '/needs-you/:itemId' }
	]);
	expect(needsCommandIssues('HubNeedsYouListPage', rows.filter(row => row.kind !== 'action'))).not.toEqual([]);
	expect(needsListStates()).toContainEqual(expect.objectContaining({
		name: 'pending approval', shows: expect.stringContaining('Cancel')
	}));
});

test('inline list fixtures actually select an option and wait for the pending writer', async () => {
	const { mergeManifestStates } = await import('../src/commands/development-tooling/factory-command/uiWiringManifestStates');
	const states = mergeManifestStates(process.cwd(), 'HubNeedsYouListPage',
		['pending approval', 'disabled'].map(name => ({ name, when: 'test', shows: 'selected', fixtureProps: {} })), []);
	const select = { selector: 'button.ask-option', nth: 0 };
	const submit = { selector: 'button[data-action="submitAnswer"]' };
	expect(needsListBindings().find(row => row.prop === 'submitAnswer')?.selector).toBe(submit.selector);
	expect(states[0]).toMatchObject({ reach: { clicks: [select], actions: [
		{ prop: 'selectOption', expectedCalls: 1 }, { prop: 'submitAnswer', expectedCalls: 0 }
	] } });
	expect(states[1]).toMatchObject({ reach: { clicks: [select, submit], actions: [
		{ prop: 'selectOption', expectedCalls: 1 }, { prop: 'submitAnswer', outcome: 'pending', expectedCalls: 1 }
	] } });
});

test('inline approval states override notApplicable without mutating ordinary populated asks', async () => {
	const { mergeManifestStates } = await import('../src/commands/development-tooling/factory-command/uiWiringManifestStates');
	const ask = { itemId: 'sample', options: [{ label: 'First' }, { label: 'Second' }] };
	const fixtureProps = { page: { asks: [ask, ask] }, card: { ask } };
	const states = mergeManifestStates(process.cwd(), 'HubNeedsYouListPage', [
		{ name: 'populated', when: 'open', shows: 'choices', fixtureProps },
		{ name: 'pending approval', notApplicable: 'mistaken' },
		{ name: 'disabled', notApplicable: 'mistaken' }
	], []);
	for (const state of states.slice(1, 3)) {
		expect(state).not.toHaveProperty('notApplicable');
		expect(state).toMatchObject({ fixtureProps: {
			page: { asks: [{ ...ask, confirm: 'deploy' }] }, card: { ask: { ...ask, confirm: 'deploy' } }
		} });
	}
	expect(ask).not.toHaveProperty('confirm');
	expect(fixtureProps.page.asks).toHaveLength(2);
});
