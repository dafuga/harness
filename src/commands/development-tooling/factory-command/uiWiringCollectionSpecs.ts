// @harness-uid u_kw7hf3onif
// Hub list-page collection specs: one typed collection per list page, bound
// to a real factory step with a typed-catalogue-proved request. Pending
// steps (absent from factory.json) retain through resolveOwner's
// missing-step path until designfix/driverfix land them.
import type { CollectionSpec } from './uiWiringCollections.types';

const homeGet = 'GET /api/hub-home';
const chatPost = 'POST /api/hub-home/chat';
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
		factory: 'HubTasksPageFactory',
		step: 'load-tasks',
		apiRequest: homeGet,
		key: 'itemId'
	},
	{
		name: 'HubProjectsPage',
		component: page('HubProjectsPage'),
		mode: 'replace',
		prop: 'projects',
		label: 'Projects',
		selector: 'ul.ny-grid',
		port: 'projectDirectory',
		factory: 'HubProjectsPageFactory',
		step: 'load-projects',
		apiRequest: homeGet,
		key: 'name',
		count: { prop: 'count', port: 'count', factory: 'HubProjectsPageFactory', step: 'load-count4' }
	},
	{
		name: 'HubPlansPage',
		component: page('HubPlansPage'),
		mode: 'replace',
		prop: 'plans',
		label: 'Plans',
		selector: 'ul.ny-grid',
		port: 'plans',
		factory: 'PlansFactory',
		step: 'load-plans',
		apiRequest: homeGet,
		key: 'id',
		count: { prop: 'count', port: 'count4', factory: 'PlansFactory', step: 'load-count4' }
	},
	{
		name: 'HubAgentsPage',
		component: page('HubAgentsPage'),
		mode: 'replace',
		prop: 'agents',
		label: 'Agents',
		selector: 'ul.ny-grid',
		port: 'agents',
		factory: 'AgentsFactory',
		step: 'load-agents',
		apiRequest: homeGet,
		key: 'id',
		rowAction: {
			prop: 'openChat',
			port: 'agentId',
			factory: 'AgentsFactory',
			step: 'open-chat',
			apiRequest: chatPost
		}
	},
	{
		name: 'HubScheduledPage',
		component: page('HubScheduledPage'),
		mode: 'replace',
		prop: 'scheduled',
		label: 'Scheduled',
		selector: 'ul.ny-grid',
		port: 'scheduled',
		factory: 'HubScheduledPageFactory',
		step: 'load-scheduled',
		apiRequest: homeGet,
		key: 'id',
		count: {
			prop: 'count',
			port: 'count4',
			factory: 'HubScheduledPageFactory',
			step: 'load-count4'
		},
		filters: [
			{
				prop: 'all',
				label: 'All',
				port: 'allRequest',
				factory: 'HubScheduledPageFactory',
				step: 'handle-all'
			},
			{
				prop: 'tracker',
				label: 'Tracker',
				port: 'trackerRequest',
				factory: 'HubScheduledPageFactory',
				step: 'handle-tracker'
			},
			{
				prop: 'claude',
				label: 'Claude',
				port: 'claudeRequest',
				factory: 'HubScheduledPageFactory',
				step: 'handle-claude'
			}
		],
		rowAction: {
			prop: 'openChat',
			port: 'agentId',
			factory: 'HubScheduledPageFactory',
			step: 'open-chat',
			apiRequest: chatPost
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
		factory: 'VaultRequestsFactory',
		step: 'read-summaries',
		apiRequest: local,
		key: 'task',
		filters: [
			{
				prop: 'pending',
				label: 'Pending',
				port: 'onPending',
				factory: 'VaultRequestsFactory',
				step: 'filter-requests'
			},
			{
				prop: 'history',
				label: 'History',
				port: 'onHistory',
				factory: 'VaultRequestsFactory',
				step: 'filter-requests'
			}
		],
		rowAction: {
			prop: 'review',
			port: 'onReview',
			factory: 'VaultRequestsFactory',
			step: 'open-native',
			apiRequest: local
		}
	},
	{
		name: 'HubProjectDetailPage',
		component: page('HubProjectDetailPage'),
		mode: 'merge',
		prop: 'apps',
		label: 'Apps',
		selector: 'ul.ny-app-grid',
		port: 'apps',
		factory: 'ProjectDetailFactory',
		step: 'read-apps',
		apiRequest: local,
		key: 'id',
		rowAction: {
			prop: 'openApp',
			port: 'onOpenApp',
			factory: 'ProjectDetailFactory',
			step: 'open-app',
			apiRequest: local
		},
		drop: [/^app\d/, /^open\d+$/, /^count\d/]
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
