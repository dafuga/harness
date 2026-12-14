// @harness-uid u_kw7hf3onif
// Hub list-page collection specs: one typed collection per list page, bound
// to a real factory step with a typed-catalogue-proved request. Pending
// steps (absent from factory.json) retain through resolveOwner's
// missing-step path until designfix/driverfix land them.
import type { CollectionSpec } from './uiWiringCollections.types';

const local = 'local only';
const page = (name: string) => `packages/reports/src/built/pages/${name}.svelte`;

export const collectionSpecs: CollectionSpec[] = [
	{
		name: 'HubTasksPage',
		component: page('HubTasksPage'),
		mode: 'replace',
		prop: 'tasks',
		label: 'Tasks',
		selector: 'ul.ny-grid',
		port: 'tasks',
		factory: 'ReadTasks',
		step: 'read-tasks',
		apiRequest: 'GET /api/tasks',
		key: 'id'
	},
	{
		name: 'HubProjectsPage',
		component: page('HubProjectsPage'),
		mode: 'replace',
		prop: 'projects',
		label: 'Projects',
		selector: 'section.projects-grid',
		port: 'projects',
		factory: 'ListProjects',
		step: 'list-projects',
		apiRequest: 'GET /api/projects',
		key: 'name',
		rowRoute: {
			prop: 'openProject',
			label: 'Open project',
			selector: 'a.open-project',
			route: '/projects/:id',
			component: 'packages/reports/src/built/components/ProjectCard.svelte'
		}
	},
	{
		name: 'HubPlansPage',
		component: page('HubPlansPage'),
		mode: 'replace',
		prop: 'plans',
		label: 'Plans',
		selector: 'ul.ny-grid',
		port: 'plans',
		factory: 'ReadPlans',
		step: 'read-plans',
		apiRequest: 'GET /api/plans',
		key: 'id',
		rowAction: {
			prop: 'toggleSteps',
			port: 'onToggleSteps',
			factory: 'ui-local',
			step: 'toggle-steps',
			apiRequest: local,
			component: 'packages/reports/src/built/components/PlanCard.svelte'
		}
	},
	{
		name: 'HubAgentsPage',
		component: page('HubAgentsPage'),
		mode: 'replace',
		prop: 'agents',
		label: 'Agents',
		selector: 'ul.ny-grid',
		port: 'agents',
		factory: 'ReadAgents',
		step: 'read-agents',
		apiRequest: 'GET /api/agents',
		key: 'id',
		rowAction: {
			prop: 'openChat',
			port: 'agentId',
			factory: 'OpenAgentChat',
			step: 'open-agent-chat',
			apiRequest: 'POST /api/hub-home/chat',
			component: 'packages/reports/src/built/components/AgentCard.svelte'
		}
	},
	{
		name: 'HubScheduledPage',
		component: page('HubScheduledPage'),
		mode: 'replace',
		prop: 'scheduled',
		label: 'Scheduled',
		selector: 'section.cal-board',
		port: 'runs',
		factory: 'ReadScheduled',
		step: 'read-scheduled',
		apiRequest: 'GET /api/scheduled',
		key: 'id',
		filters: [
			{
				prop: 'all',
				label: 'All',
				port: 'onAll',
				factory: 'ui-local',
				step: 'filter-scheduled'
			},
			{
				prop: 'tracker',
				label: 'Tracker',
				port: 'onTracker',
				factory: 'ui-local',
				step: 'filter-scheduled'
			},
			{
				prop: 'claude',
				label: 'Claude',
				port: 'onClaude',
				factory: 'ui-local',
				step: 'filter-scheduled'
			}
		],
		localControls: [
			{ prop: 'viewWeek', label: 'Week', selector: 'button#pg-view-week', port: 'onViewWeek', step: 'calendar-view' },
			{ prop: 'viewMonth', label: 'Month', selector: 'button#pg-view-month', port: 'onViewMonth', step: 'calendar-view' },
			{ prop: 'prevRange', label: 'Previous', selector: 'button#pg-prev', port: 'onPrevRange', step: 'calendar-nav' },
			{ prop: 'today', label: 'Today', selector: 'button#pg-today', port: 'onToday', step: 'calendar-nav' },
			{ prop: 'nextRange', label: 'Next', selector: 'button#pg-next', port: 'onNextRange', step: 'calendar-nav' },
			{ prop: 'selectRun', label: 'Select run', selector: 'button.cal-event', port: 'onSelectRun', step: 'calendar-select' },
			{ prop: 'openEarlierRuns', label: 'Earlier runs', selector: 'button#pg-earlier-runs', port: 'onOpenEarlierRuns', step: 'calendar-earlier' },
			{ prop: 'closeDetail', label: 'Close', selector: 'button#pg-close-detail', port: 'onCloseDetail', step: 'calendar-detail' },
			{ prop: 'onRetry', label: 'Try again', selector: 'button#pg-retry', port: 'onRetry', step: 'calendar-retry' },
			{ kind: 'field', prop: 'loading', label: 'Loading', selector: '[data-part="HubScheduledPage"] [data-status="loading"]', port: 'loading', step: 'calendar-status' },
			{ kind: 'field', prop: 'loadError', label: 'Load error', selector: '[data-part="HubScheduledPage"] [data-status="error"]', port: 'loadError', step: 'calendar-status' },
			{ kind: 'field', prop: 'referenceDate', label: 'Reference clock', selector: 'span.cal-range', port: 'referenceDate', step: 'calendar-clock' },
			{ kind: 'field', prop: 'openChatUnavailableReason', label: 'Open chat reason', selector: 'p.cal-disabled-reason', port: 'openChatUnavailableReason', step: 'calendar-detail' }
		],
		rowAction: {
			prop: 'openChat',
			port: 'agentId',
			factory: 'OpenAgentChat',
			step: 'open-agent-chat',
			apiRequest: 'POST /api/hub-home/chat',
			component: 'packages/reports/src/built/components/ScheduledCard.svelte'
		}
	},
	{
		name: 'HubVaultPage',
		component: page('HubVaultPage'),
		mode: 'replace',
		prop: 'requests',
		label: 'Requests',
		selector: 'ul.ny-grid',
		port: 'requests',
		factory: 'ReadRequests',
		step: 'read-requests',
		apiRequest: 'GET /api/vault/requests',
		key: 'task',
		filters: [
			{
				prop: 'pending',
				label: 'Pending',
				port: 'onPending',
				factory: 'ui-local',
				step: 'filter-requests'
			},
			{
				prop: 'history',
				label: 'History',
				port: 'onHistory',
				factory: 'ui-local',
				step: 'filter-requests'
			}
		],
		drop: [/^review$/i]
	},
	{
		name: 'HubProjectDetailPage',
		component: page('HubProjectDetailPage'),
		mode: 'merge',
		prop: 'project',
		label: 'Project',
		selector: 'main .ny-project',
		port: 'project',
		factory: 'ReadProject',
		step: 'read-project',
		apiRequest: 'GET /api/projects/:projectId',
		key: 'id',
		drop: [/^apps?\d*/i, /^showApps$/i, /^open(?:App|Project|\d+)?$/i, /^count\d*/i]
	}
];

/** Page stem: HubTasksPage, Tasks and .../HubTasksPage.svelte all stem to tasks. */
export function collectionStem(name: string): string {
	const base = (name.split('/').pop() ?? name).replace(/\.svelte$/, '');
	return base
		.replace(/^Hub/, '')
		.replace(/Page$/, '')
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '');
}

export function isNeedsListTargetName(name: string): boolean {
	return /(NeedsYou|HubNeedsYou)/.test(name);
}

export function collectionSpecFor(target: string): CollectionSpec | undefined {
	if (isNeedsListTargetName(target)) return undefined;
	const stem = collectionStem(target);
	return collectionSpecs.find((s) => collectionStem(s.name) === stem);
}

/** Audit kind for every Hub page: list, merge, needs (needsbind owns) or passthrough. */
export function collectionPageKind(target: string): string {
	if (isNeedsListTargetName(target)) return 'needs';
	const mode = collectionSpecFor(target)?.mode;
	return mode === 'replace' ? 'list' : (mode ?? 'passthrough');
}

/** Spec-owned props (collection, count, filters, row action) for a target. */
export function collectionProps(target: string): string[] {
	const spec = collectionSpecFor(target);
	if (!spec) return [];
	return [
		spec.prop,
		spec.count?.prop,
		...(spec.filters ?? []).map((f) => f.prop),
		spec.rowAction?.prop
	].filter((p): p is string => !!p);
}

export function isCollectionProp(target: string, prop: string): boolean {
	return collectionProps(target).includes(prop);
}
