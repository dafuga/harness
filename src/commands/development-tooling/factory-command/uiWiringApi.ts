// @harness-uid u_kw7hf3onif
import { toKebabCase, toPascalCase } from '../../../core/case';
import type { DiscoveredEndpoint, DiscoveredFactory, DiscoveryCatalog } from './uiWiringDiscovery';

export interface RouteDestination {
	factory: string;
	step: string;
	port: string;
	apiRequest: string;
}

const ROUTE_HINTS: Record<string, { factory: string; step: string; apiPath: string }> = {
	'/home': { factory: 'HomeFactory', step: 'load-overview', apiPath: '/api/hub-home' },
	'/tasks': { factory: 'TasksFactory', step: 'load-tasks', apiPath: '/api/tracker-overview' },
	'/tasks/:id': {
		factory: 'TaskDetailFactory',
		step: 'read-card',
		apiPath: '/api/tracker-overview'
	},
	'/reminders': {
		factory: 'RemindersFactory',
		step: 'read-reminders',
		apiPath: '/api/hub-personal'
	},
	'/agents': { factory: 'AgentsFactory', step: 'load-agents', apiPath: '/api/hub-home/agents' },
	'/projects': {
		factory: 'ProjectsFactory',
		step: 'load-projects',
		apiPath: '/api/project-overview'
	},
	'/projects/:id': {
		factory: 'ProjectDetailFactory',
		step: 'select-project',
		apiPath: '/api/project-overview'
	},
	'/projects/:id/factories': {
		factory: 'ExplorerFactory',
		step: 'read-registered-units-and-factories',
		apiPath: '/api/project-overview'
	},
	'/explore': {
		factory: 'ExplorerFactory',
		step: 'read-registered-units-and-factories',
		apiPath: '/api/project-overview'
	},
	'/feedback': {
		factory: 'FeedbackFactory',
		step: 'capture-page-context',
		apiPath: '/api/hub-home'
	},
	'/devices': {
		factory: 'AuthDevicesFactory',
		step: 'determine-gate-state',
		apiPath: '/api/hub-home'
	},
	'/scheduled': {
		factory: 'ScheduledFactory',
		step: 'load-scheduled',
		apiPath: '/api/tracker-overview'
	},
	'/plans': { factory: 'PlansFactory', step: 'load-plans', apiPath: '/api/hub-home/doc' },
	'/plans/:id': { factory: 'PlanDetailFactory', step: 'load-plan', apiPath: '/api/hub-home/doc' },
	'/settings': { factory: 'SettingsFactory', step: 'load-settings', apiPath: '/api/hub-home' },
	'/vault': { factory: 'VaultRequestsFactory', step: 'read-summaries', apiPath: '/api/hub-home' },
	'/needs-you': {
		factory: 'NeedsYouFactory',
		step: 'load-needs-you',
		apiPath: '/api/tracker-overview'
	}
};

const LOCAL_ONLY_STEP_RE =
	/\b(select-tab|filter-requests|return-home|open-native|open-detail|open-project|more-phone|appearance|handle-all|handle-tracker|handle-claude|handle-pending|handle-history|handle-more)\b/i;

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
			apiRequest: pickEndpoint(catalog.endpoints, hint.apiPath, 'GET')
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
