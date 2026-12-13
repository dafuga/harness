import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, test } from 'vitest';
import { planUi } from '../src/commands/development-tooling/factory-command/uiWiringPlan';
import { verifyUi } from '../src/commands/development-tooling/factory-command/uiWiringSource';
import {
	typedBindingIssue,
	typedCatalogue
} from '../src/commands/development-tooling/factory-command/uiWiringTypedBind';
import {
	NEEDS_ANSWER_COMPONENT,
	NEEDS_ANSWER_PATH,
	NEEDS_HOME_PATH,
	NEEDS_LIST_COMPONENT,
	correctNeedsBindings,
	isNeedsAnswerTarget,
	isNeedsListTarget,
	needsAnswerBindings,
	needsAnswerStates,
	needsCommandIssues,
	needsCommandPromptText,
	needsInventory,
	needsListBindings,
	needsListStates,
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
const SECTION_HEADING_COMPONENT =
	'packages/reports/src/built/components/shared-primitives/SectionHeading.svelte';
const CARD_FRAME_COMPONENT =
	'packages/reports/src/built/components/shared-primitives/CardFrame.svelte';
const HUB_HOME_CHOICES_COMPONENT =
	'packages/reports/src/components/projects-sessions/hub-home/HubHomeChoices.svelte';
const wave = (files: { path: string; content: string }[]) => JSON.stringify({ files });
const headingAnswerSource = [
	'<script lang="ts">',
	"import type { SectionHeadingProps } from './SectionHeading.types';",
	'let {title}: SectionHeadingProps = $props();',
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
	"import type { SectionHeadingProps } from './SectionHeading.types';",
	'let {}: SectionHeadingProps = $props();',
	'</script>',
	'<a href="/needs-you">Needs you</a>'
].join('\n');
const listCardSource = [
	'<script lang="ts">',
	"import type { CardFrameProps } from './CardFrame.types';",
	'let {asks}: CardFrameProps = $props();',
	'</script>',
	'<section data-field="asks">{#each asks as ask}<article><h2>{ask.title}</h2></article>{/each}</section>'
].join('\n');
const listSource = [
	'<script lang="ts">',
	"import type { HubNeedsYouListPageProps } from './HubNeedsYouListPage.types';",
	'let {}: HubNeedsYouListPageProps = $props();',
	'</script>',
	'<main class="ny"><p>Open asks</p></main>'
].join('\n');

test('correction collapses per-sample actions into the options collection and one submit', () => {
	const corrected = correctNeedsBindings('HubNeedsYouAnswerPage', wrongAnswerRows);
	const actions = corrected.filter((b) => b.kind === 'action');
	const fields = corrected.filter((b) => b.kind === 'field');
	expect(actions.map((b) => b.prop)).toEqual(['submitAnswer']);
	expect(actions[0].apiRequest).toBe('POST ' + NEEDS_ANSWER_PATH);
	expect(actions[0].factory).toBe('NeedsYouAnswerFactory');
	expect(fields.map((b) => b.prop).sort()).toEqual(['confirm', 'options', 'question', 'title']);
	for (const field of fields) expect(field.apiRequest).toBe('GET ' + NEEDS_HOME_PATH);
	expect(corrected.some((b) => b.kind === 'route' && b.route === '/needs-you')).toBe(true);
	expect(needsCommandIssues('HubNeedsYouAnswerPage', corrected)).toEqual([]);
	// Deterministic: shuffled input and repeated calls give identical output.
	expect(correctNeedsBindings('HubNeedsYouAnswerPage', [...wrongAnswerRows].reverse())).toEqual(
		corrected
	);
	expect(correctNeedsBindings('HubNeedsYouAnswerPage', wrongAnswerRows)).toEqual(corrected);
	expect(correctNeedsBindings('HubNeedsYouAnswerPage', needsAnswerBindings())).toEqual(corrected);
});

test('fail-closed issues name per-sample handlers, wrong endpoints and list picks', () => {
	const issues = needsCommandIssues('HubNeedsYouAnswerPage', wrongAnswerRows).join('\n');
	expect(issues).toMatch(/exactly one submit action/);
	expect(issues).toMatch(/per-sample/);
	expect(issues).toMatch(/POST \/api\/hub-home\/chat/);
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
			factory: 'NeedsYouAnswerFactory',
			step: 'submit-answer',
			port: 'option',
			apiRequest: 'POST ' + NEEDS_ANSWER_PATH
		}
	];
	expect(needsCommandIssues('HubNeedsYouListPage', listWithPick).join('\n')).toMatch(
		/list tiles[\s\S]*must not bind actions/
	);
	expect(needsCommandIssues('HubNeedsYouListPage', needsListBindings())).toEqual([]);
});

test('corrected answer and list plans pass planUi and the strict source validator', () => {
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
					{ path: SECTION_HEADING_COMPONENT, content: headingAnswerSource },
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
		expect(listPlan.bindings.filter((b) => b.kind === 'action')).toEqual([]);
		expect(
			verifyUi(
				listPlan,
				wave([
					{ path: SECTION_HEADING_COMPONENT, content: listHeadingSource },
					{ path: CARD_FRAME_COMPONENT, content: listCardSource },
					{ path: NEEDS_LIST_COMPONENT, content: listSource }
				])
			)
		).toEqual([]);
	});
});

test('every corrected row is proved by the real Hub typed catalogue', () => {
	const typed = typedCatalogue(repoRoot);
	expect(typed).not.toBeNull();
	if (!typed || 'error' in typed) throw new Error('typed catalogue unresolved');
	for (const row of [...needsAnswerBindings(), ...needsListBindings()]) {
		if (row.kind === 'route') continue;
		expect(typedBindingIssue(typed.catalogue, row), row.prop).toBeNull();
	}
});

test('prompt hook pins collection rendering, confirm warning and list tile rule', () => {
	const text = needsCommandPromptText();
	for (const needle of [
		NEEDS_ANSWER_PATH,
		'Recommended',
		'deploy',
		'money',
		'secret',
		'{#each options',
		'Other',
		'list tiles'
	])
		expect(text).toContain(needle);
	expect(isNeedsAnswerTarget('NeedsYouAnswer')).toBe(true);
	expect(isNeedsAnswerTarget('HubNeedsYouAnswerPage')).toBe(true);
	expect(isNeedsListTarget('HubNeedsYouListPage')).toBe(true);
	expect(isNeedsListTarget('HubNeedsYouAnswerPage')).toBe(false);
});
