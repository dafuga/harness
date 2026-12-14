// @harness-uid u_kw7hf3onif
import { toKebabCase, toPascalCase } from '../../../core/case';
import type { DiscoveredEndpoint, DiscoveredFactory, DiscoveryCatalog } from './uiWiringDiscovery';

export interface RouteDestination {
	factory: string;
	step: string;
	port: string;
	apiRequest: string;
}

// A navigation target points to the entry operation. The page plan adds its other reads.
// ReadPlans includes the step list, so plan detail uses the same read as the list.
const ROUTE_HINTS: Record<string, { factory: string; step: string; apiPath: string }> = {
	'/home': {
		factory: 'ReadOverviewStatus',
		step: 'read-overview-status',
		apiPath: '/api/status/overview'
	},
	'/tasks': { factory: 'ReadTasks', step: 'read-tasks', apiPath: '/api/tasks' },
	'/tasks/:id': { factory: 'ReadTaskDetail', step: 'read-task-detail', apiPath: '/api/tasks/:id' },
	'/reminders': { factory: 'ReadReminders', step: 'read-reminders', apiPath: '/api/reminders' },
	'/agents': { factory: 'ReadAgents', step: 'read-agents', apiPath: '/api/agents' },
	'/projects': { factory: 'ListProjects', step: 'list-projects', apiPath: '/api/projects' },
	'/projects/:id': {
		factory: 'ReadProject',
		step: 'read-project',
		apiPath: '/api/projects/:projectId'
	},
	'/scheduled': { factory: 'ReadScheduled', step: 'read-scheduled', apiPath: '/api/scheduled' },
	'/plans': { factory: 'ReadPlans', step: 'read-plans', apiPath: '/api/plans' },
	'/plans/:id': { factory: 'ReadPlans', step: 'read-plans', apiPath: '/api/plans' },
	'/settings': { factory: 'ReadSession', step: 'read-session', apiPath: '/api/auth/status' },
	'/vault': { factory: 'ReadRequests', step: 'read-requests', apiPath: '/api/vault/requests' },
	'/needs-you': { factory: 'ReadOpenAsks', step: 'read-open-asks', apiPath: '/api/needs-you' }
};

const LOCAL_ONLY_STEP_RE =
	/\b(select-tab|filter-requests|filter-scheduled|return-home|open-native|open-detail|open-project|more-phone|appearance|handle-all|handle-tracker|handle-claude|handle-pending|handle-history|handle-more)\b/i;

function pickEndpoint(
	endpoints: DiscoveredEndpoint[],
	preferredPath: string,
	method: string
): string {
	const exact = endpoints.find((e) => e.path === preferredPath);
	if (exact) {
		const m = exact.methods.includes(method) ? method : (exact.methods[0] ?? method);
		return `${m} ${exact.path}`;
	}
	return `${method} ${preferredPath}`;
}

function findLoadStep(
	fac: DiscoveredFactory | undefined,
	fallbackStep: string
): { id: string; port: string } {
	if (!fac) return { id: fallbackStep, port: 'load' };
	const hit =
		fac.steps.find((s) => s.id === fallbackStep) ??
		fac.steps.find((s) => /^(read|load|select|list|fetch|get)-/i.test(s.id)) ??
		fac.steps[0];
	return { id: hit?.id ?? fallbackStep, port: hit?.outputs[0] ?? hit?.inputs[0] ?? 'load' };
}

export function resolveRouteDestination(
	route: string,
	catalog: DiscoveryCatalog
): RouteDestination {
	const norm = route.trim().toLowerCase();
	const hint = ROUTE_HINTS[norm];
	if (hint) {
		const fac = catalog.factories.find((f) => f.name === hint.factory);
		const step = findLoadStep(fac, hint.step);
		return {
			factory: hint.factory,
			step: step.id,
			port: step.port,
			apiRequest: 'GET ' + hint.apiPath
		};
	}
	const slug = norm.replace(/^\/+|\/:id$/g, '').replace(/[^a-z0-9-]+/g, '-') || 'page';
	const domain = toPascalCase(slug) || 'Page';
	return {
		factory: `${domain}Factory`,
		step: `load-${toKebabCase(slug) || 'page'}`,
		port: 'load',
		apiRequest: pickEndpoint(catalog.endpoints, `/api/${slug}`, 'GET')
	};
}

const API_DOMAIN_RULES: Array<{ re: RegExp; method: string; path: string }> = [
	{ re: /\b(chief|chat)\b/i, method: 'POST', path: '/api/hub-home/chat' },
	{ re: /\b(personal|reminder)\b/i, method: 'GET', path: '/api/hub-personal' },
	{ re: /\b(agent)\b/i, method: 'GET', path: '/api/hub-home/agents' },
	{ re: /\b(project|app)\b/i, method: 'GET', path: '/api/project-overview' },
	{ re: /\b(plan|step)\b/i, method: 'GET', path: '/api/hub-home/doc' },
	{ re: /\b(approve|revise|other|needs.?you)\b/i, method: 'POST', path: '/api/tracker-overview' },
	{
		re: /\b(task|blocked|progress|scheduled|tracker)\b/i,
		method: 'GET',
		path: '/api/tracker-overview'
	},
	{
		re: /\b(vault|account|scope|home|setting|quota|computer|work|device|download|manage)\b/i,
		method: 'GET',
		path: '/api/hub-home'
	}
];

export function resolveStepApiRequest(
	binding: {
		kind: 'action' | 'field' | 'route';
		route?: string;
		label: string;
		component?: string;
		factory: string;
		step: string;
	},
	catalog: DiscoveryCatalog
): string {
	if (binding.kind === 'route' && binding.route) {
		return resolveRouteDestination(binding.route, catalog).apiRequest;
	}
	if (binding.kind === 'action' && LOCAL_ONLY_STEP_RE.test(binding.step)) {
		return 'local only';
	}
	if (binding.factory === 'ReadSession') return 'GET /api/auth/status';
	if (binding.factory === 'SignOut') return 'POST /api/auth/logout';
	if (binding.factory === 'ReadDevices') return 'GET /api/account/devices';
	if (binding.factory === 'ReadComputers') return 'GET /api/remote/hosts';
	if (binding.factory === 'ReadQuota') return 'GET /api/status/quota';
	if (binding.factory === 'ReadOverviewStatus') return 'GET /api/status/overview';
	if (binding.factory === 'ReadChiefMessages') return 'GET /api/chief/messages';
	if (binding.factory === 'ReadPartsOverview') return 'GET /api/projects/:projectId/parts/overview';
	if (binding.factory === 'ReadPartsList' || binding.factory === 'ReadPartDetail') {
		const ctx = `${binding.component ?? ''} ${binding.label}`;
		const kind = /Component/i.test(ctx) ? 'components' : /Factor/i.test(ctx) ? 'factories' : 'pages';
		return binding.factory === 'ReadPartDetail'
			? `GET /api/projects/:projectId/parts/${kind}/:partId`
			: `GET /api/projects/:projectId/parts/${kind}`;
	}
	const read = Object.values(ROUTE_HINTS).find(
		(hint) => hint.factory === binding.factory && hint.step === binding.step
	);
	if (read) return 'GET ' + read.apiPath;
	return inferUnmappedRequest(binding, catalog);
}

function inferUnmappedRequest(
	binding: Parameters<typeof resolveStepApiRequest>[0],
	catalog: DiscoveryCatalog
): string {
	const text = `${binding.factory} ${binding.step} ${binding.label}`;
	const isMutation =
		binding.kind === 'action' &&
		/\b(new|create|save|submit|approve|revise|other|chat|chief|delete)\b/i.test(text);
	for (const rule of API_DOMAIN_RULES) {
		if (!rule.re.test(text)) continue;
		let method = rule.method;
		if (binding.kind === 'field') method = 'GET';
		else if (isMutation) method = 'POST';
		return pickEndpoint(catalog.endpoints, rule.path, method);
	}
	return 'local only';
}
