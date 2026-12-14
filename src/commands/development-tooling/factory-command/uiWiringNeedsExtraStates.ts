// Extra canonical states for HubNeedsYouAnswerPage (v13.1: option grid, Other/reply free text,
// Request changes comment flow, clickable links, and TasksBoard drawer reuse).
import { needsAnswerCanonicalReach } from './uiWiringNeedsStates';

const FORM_KEY = 'packages/reports/src/built/components/AskAnswerForm.svelte';
const HEADING_KEY = 'packages/reports/src/built/components/PageHeading.svelte';

const NO_CONFIRM_ASK = {
	id: 'ask-2',
	itemId: 'item-2',
	agentId: 'agent-2',
	title: 'Choose the meeting time',
	question: 'Which time works best for the planning meeting?',
	options: [
		{ label: 'Morning slot', effect: 'Schedules the meeting in the morning', recommended: true },
		{ label: 'Afternoon slot', effect: 'Schedules the meeting in the afternoon' }
	],
	confirm: null
};

const DELIVERY_REVIEW_ASK = {
	id: 'ask-3',
	itemId: 'item-3',
	agentId: 'agent-3',
	title: 'Review the v13 preview delivery',
	question: 'Does the v13 preview meet the release bar? See https://preview.example.test/v13',
	options: [
		{ label: 'Approve delivery', effect: 'Accepts the build and marks it ready to ship', recommended: true },
		{ label: 'Request changes', effect: 'Returns the build with your required changes' }
	],
	confirm: null
};

const LONG_QUESTION_ASK = {
	id: 'ask-4',
	itemId: 'item-4',
	agentId: 'agent-4',
	title: 'Confirm rollout checklist and staging link',
	question:
		'Before promoting the release, please review the full verification matrix at https://docs.example.test/releases/2026-12/hub-v13-deployment-checklist?section=verification-matrix&env=staging and confirm which rollout path to take.',
	options: [
		{
			label: 'Canary rollout',
			effect: 'Follows the staged checklist at https://status.example.test/pipelines/canary-rollout',
			recommended: true
		},
		{ label: 'Hold release', effect: 'Keeps the current production build active until tomorrow' }
	],
	confirm: null
};

function makeFixtureProps(
	baseFp: Record<string, Record<string, unknown>>,
	pageKey: string,
	ask: typeof NO_CONFIRM_ASK
): Record<string, Record<string, unknown>> {
	return {
		...baseFp,
		[pageKey]: { sampleMode: false, ask },
		[FORM_KEY]: { question: ask.question, options: ask.options, confirm: ask.confirm },
		[HEADING_KEY]: { title: ask.title }
	};
}

export interface NeedsAnswerExtraState {
	name: string;
	when: string;
	shows: string;
	fixtureProps: Record<string, Record<string, unknown>>;
	reach?: Record<string, unknown>;
}

/** Build the v13.1 extra states for HubNeedsYouAnswerPage while preserving all existing states. */
export function buildNeedsAnswerExtraStates(
	fp: Record<string, Record<string, unknown>>,
	pageKey: string
): NeedsAnswerExtraState[] {
	const baseLive = { ...fp, [pageKey]: { ...(fp[pageKey] ?? {}), sampleMode: false } };
	return [
		{
			name: 'sampleSent',
			when: 'sampleMode is true, user selects an option, clicks Submit answer and confirms',
			shows: 'Visible notice "Sample mode: nothing was sent." plus link back to /needs-you, 0 submitAnswer calls, never "Answer sent"',
			fixtureProps: { ...fp, [pageKey]: { ...(fp[pageKey] ?? {}), sampleMode: true } },
			reach: needsAnswerCanonicalReach('sampleSent')
		},
		{
			name: 'otherOpen',
			when: 'User clicks the "Other / reply" tile at the end of the options grid',
			shows: 'Your answer textarea opens below the grid, Submit answer disabled while empty, 0 submit calls',
			fixtureProps: baseLive,
			reach: needsAnswerCanonicalReach('otherOpen')
		},
		{
			name: 'otherTyped',
			when: 'User opens "Other / reply" and types a free-text answer',
			shows: 'Typed text in Your answer textarea, Submit answer enabled, 0 submit calls',
			fixtureProps: baseLive,
			reach: needsAnswerCanonicalReach('otherTyped')
		},
		{
			name: 'otherConfirming',
			when: 'Ask with confirm deploy, user opens "Other / reply", types text, and clicks Submit answer',
			shows: 'Mapped deploy confirm box with Confirm and Cancel inside form, Submit answer hidden, 0 submit calls',
			fixtureProps: baseLive,
			reach: needsAnswerCanonicalReach('otherConfirming')
		},
		{
			name: 'otherSent',
			when: 'Ask without confirm, user opens "Other / reply", types text, and submits',
			shows: 'Answer sent notice and Back to Needs you link on separate lines, 1 submit call with text only (no option or confirmed)',
			fixtureProps: makeFixtureProps(fp, pageKey, NO_CONFIRM_ASK),
			reach: needsAnswerCanonicalReach('otherSent')
		},
		{
			name: 'requestChanges',
			when: 'Delivery review ask, user selects "Request changes", types a comment, and submits',
			shows: 'What should change? textarea opens for Request changes comment, submits "Request changes\\n" + comment and shows Answer sent',
			fixtureProps: makeFixtureProps(fp, pageKey, DELIVERY_REVIEW_ASK),
			reach: needsAnswerCanonicalReach('requestChanges')
		},
		{
			name: 'longQuestion',
			when: 'Open ask with a long multi-sentence question and option containing HTTP/HTTPS URLs',
			shows: 'Long question and option URLs rendered as clickable external links (new tab, noopener noreferrer) that wrap without horizontal overflow',
			fixtureProps: makeFixtureProps(fp, pageKey, LONG_QUESTION_ASK)
		}
	];
}
