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
		selector: 'ul.ny-grid',
		port: 'projects',
		factory: 'ListProjects',
		step: 'list-projects',
		apiRequest: 'GET /api/projects',
		key: 'name'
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
		selector: 'ul.ny-grid',
		port: 'runs',
		factory: 'ReadScheduled',
		step: 'read-scheduled',
		apiRequest: 'GET /api/scheduled',
		key: 'id',
		filters: [
			{
				prop: 'all',
				label: 'All',
				port: 'source',
				factory: 'ReadScheduled',
				step: 'read-scheduled'
			},
			{
				prop: 'tracker',
				label: 'Tracker',
				port: 'source',
				factory: 'ReadScheduled',
				step: 'read-scheduled'
			},
			{
				prop: 'claude',
				label: 'Claude',
				port: 'source',
				factory: 'ReadScheduled',
				step: 'read-scheduled'
			}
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
		rowAction: {
			prop: 'review',
			port: 'onReview',
			factory: 'ui-local',
			step: 'open-native',
			apiRequest: local,
			component: 'packages/reports/src/built/components/VaultRequestCard.svelte'
		}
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
		filters: [
			{
				prop: 'changeHistory',
				label: 'Change history',
				port: 'onChangeHistory',
				factory: 'ui-local',
				step: 'select-tab'
			}
		],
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
