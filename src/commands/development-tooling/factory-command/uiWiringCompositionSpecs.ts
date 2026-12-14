import type { CompositionRequirement, CompositionSpec } from './uiWiringComposition.types';

export const BUILT_COMPONENTS_ROOT = 'packages/reports/src/built/components/';

const pageHeading: CompositionRequirement = {
	name: 'PageHeading',
	component: BUILT_COMPONENTS_ROOT + 'PageHeading.svelte',
	role: 'the page header (h1 title, optional subtitle, optional count pill, optional right slot for tabs or one action)'
};

const req = (
	name: string,
	component: string,
	role: string,
	alt?: { name: string; component: string }
): CompositionRequirement => ({
	name,
	component,
	role,
	...(alt ? { alt } : {})
});

const specs: CompositionSpec[] = [
	{
		page: 'HubHomePage',
		required: [
			pageHeading,
			req(
				'StatusCard',
				BUILT_COMPONENTS_ROOT + 'StatusCard.svelte',
				'each overview status card used four times (Needs you, Blocked, In progress, Agents) backed by ReadOverviewStatus'
			)
		]
	},
	{
		page: 'HubTasksPage',
		required: [
			pageHeading,
			req('TaskCard', BUILT_COMPONENTS_ROOT + 'TaskCard.svelte', 'each task card (one TaskSummary + open action)')
		]
	},
	{
		page: 'HubProjectsPage',
		required: [
			pageHeading,
			req(
				'ProjectCard',
				BUILT_COMPONENTS_ROOT + 'ProjectCard.svelte',
				'each project card (one ProjectSummary + open action)'
			)
		]
	},
	{
		page: 'HubPlansPage',
		required: [
			pageHeading,
			req('PlanCard', BUILT_COMPONENTS_ROOT + 'PlanCard.svelte', 'each plan card (one PlanSummary + toggleSteps action)')
		]
	},
	{
		page: 'HubAgentsPage',
		required: [
			pageHeading,
			req('AgentCard', BUILT_COMPONENTS_ROOT + 'AgentCard.svelte', 'each agent card (one AgentSummary + openChat action)')
		]
	},
	{
		page: 'HubScheduledPage',
		required: [
			pageHeading,
			req(
				'ScheduledCalendar',
				BUILT_COMPONENTS_ROOT + 'ScheduledCalendar.svelte',
				'calendar component (Mon-Sun week view default, month view, phone day agenda, source colour + label, click run to select; keeps calendar controls: Prev/Today/Next, Week/Month, All/Tracker/Claude, day cells, event blocks)'
			),
			req(
				'ScheduledCard',
				BUILT_COMPONENTS_ROOT + 'ScheduledCard.svelte',
				'scheduled run detail card shown when a calendar run is clicked (one ScheduledRunSummary + recurrence text + openChat action)'
			),
			req(
				'ActionButton',
				BUILT_COMPONENTS_ROOT + 'ActionButton.svelte',
				'real action buttons (Try again, Open chat, Close) while calendar toolbar/grid controls stay own'
			),
			req(
				'InlineNotice',
				BUILT_COMPONENTS_ROOT + 'InlineNotice.svelte',
				'page status banners (Load error, Loading)'
			),
			req(
				'StatusPill',
				BUILT_COMPONENTS_ROOT + 'StatusPill.svelte',
				'scheduled run status labels (Has not started, Running, No result recorded, Upcoming)'
			)
		]
	},
	{
		page: 'HubVaultPage',
		required: [
			pageHeading,
			req(
				'VaultRequestCard',
				BUILT_COMPONENTS_ROOT + 'VaultRequestCard.svelte',
				'each vault request card (one VaultRequestSummary; no Review button since approval happens on phone)'
			)
		]
	},
	{ page: 'HubProjectDetailPage', required: [pageHeading] },
	{ page: 'HubTaskDetailPage', required: [pageHeading] },
	{ page: 'HubSettingsPage', required: [pageHeading] },
	{
		page: 'HubRemindersPage',
		required: [
			pageHeading,
			req('ReminderCard', BUILT_COMPONENTS_ROOT + 'ReminderCard.svelte', 'each reminder card (one ReminderSummary)')
		]
	},
	{
		page: 'HubNeedsYouAnswerPage',
		required: [
			pageHeading,
			req(
				'AskAnswerForm',
				BUILT_COMPONENTS_ROOT + 'AskAnswerForm.svelte',
				'the typed ask answer form (question, full-width options, optional confirm step, local selection, SubmitAnswer)'
			)
		]
	},
	{
		page: 'HubNeedsYouListPage',
		required: [
			pageHeading,
			req(
				'AskCard',
				BUILT_COMPONENTS_ROOT + 'AskCard.svelte',
				'each open ask card (one OpenAskSummary + link to answer page, never a form)'
			)
		]
	},
	{
		page: 'TasksBoard',
		required: [
			req('TaskCard', BUILT_COMPONENTS_ROOT + 'TaskCard.svelte', 'every column card (including Needs-you one-tap options + Other / reply; no form in the card)'),
			req('AskAnswerForm', BUILT_COMPONENTS_ROOT + 'AskAnswerForm.svelte', 'the drawer answer form (full question, options grid, free text, confirm step)')
		]
	},
	{ page: 'ProjectParts', required: [pageHeading] },
	{ page: 'ProjectPages', required: [pageHeading] },
	{ page: 'ProjectPageDetail', required: [pageHeading] },
	{ page: 'ProjectComponents', required: [pageHeading] },
	{ page: 'ProjectComponentDetail', required: [pageHeading] },
	{ page: 'ProjectFactories', required: [pageHeading] },
	{ page: 'ProjectFactoryDetail', required: [pageHeading] }
];

export function canonicalComponentPath(path: string): string {
	return path.replace('packages/hub/src/built/', 'packages/reports/src/built/');
}

function pageKey(target: string): string {
	return target.replace(/^Hub/, '').replace(/Page$/, '').toLowerCase();
}

export function compositionSpecFor(target: string): CompositionSpec | undefined {
	const name = target.trim();
	const key = pageKey(name);
	// Hub pages, *Page targets, and the 7 Project* Explorer pages compose; bare sample names (TaskDetail, Cart) pass through.
	if (!/^Hub/.test(name) && !/Page$/.test(name) && !/^TasksBoard$/i.test(name) && !/^project(?:parts|pages|pagedetail|components|componentdetail|factories|factorydetail)$/.test(key))
		return undefined;
	return specs.find((s) => pageKey(s.page) === key);
}

export function isCompositionTarget(target: string): boolean {
	return compositionSpecFor(target) !== undefined;
}
