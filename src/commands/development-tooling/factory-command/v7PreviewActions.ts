export interface V7PlanActionBinding {
	prop: string;
	label?: string;
	route?: string;
	apiRequest?: string;
	factory: string;
	step: string;
}

export type V7ActionKind = 'route' | 'filter' | 'local-toggle' | 'operation' | 'disabled';

export interface V7ClassifiedAction {
	prop: string;
	label: string;
	factory: string;
	step: string;
	kind: V7ActionKind;
	route?: string;
	method?: 'POST' | 'PUT' | 'PATCH' | 'DELETE';
	path?: string;
	filterKey?: string;
	filterValue?: string;
	disabledReason?: string;
}

export interface V7PageActionPlan {
	routes: V7ClassifiedAction[];
	filters: V7ClassifiedAction[];
	localToggles: V7ClassifiedAction[];
	operations: V7ClassifiedAction[];
	disabled: Array<{ prop: string; reason: string }>;
}

const HTTP_WRITE_RE = /^(POST|PUT|PATCH|DELETE)\s+(\/\S+)$/i;

export function classifyV7Action(binding: V7PlanActionBinding): V7ClassifiedAction {
	const label = binding.label?.trim() || binding.prop;
	const base = { prop: binding.prop, label, factory: binding.factory, step: binding.step };

	if (binding.route) {
		return { ...base, kind: 'route', route: binding.route };
	}

	if (
		(binding.factory === 'ReadScheduled' || binding.factory === 'ui-local') &&
		['all', 'tracker', 'claude'].includes(binding.prop.toLowerCase())
	) {
		return { ...base, kind: 'filter', filterKey: 'source', filterValue: binding.prop.toLowerCase() };
	}

	if (
		binding.factory === 'ui-local' &&
		(binding.step === 'filter-requests' || ['pending', 'history'].includes(binding.prop.toLowerCase()))
	) {
		return { ...base, kind: 'filter', filterKey: 'status', filterValue: binding.prop.toLowerCase() };
	}

	if (
		binding.factory === 'ui-local' &&
		(binding.step === 'toggle-steps' ||
			binding.step === 'select-tab' ||
			/filter|toggle|select|tab/i.test(binding.step))
	) {
		return { ...base, kind: 'local-toggle' };
	}

	const writeMatch = HTTP_WRITE_RE.exec(binding.apiRequest?.trim() ?? '');
	if (writeMatch) {
		return {
			...base,
			kind: 'operation',
			method: writeMatch[1].toUpperCase() as 'POST' | 'PUT' | 'PATCH' | 'DELETE',
			path: writeMatch[2]
		};
	}

	if (binding.factory === 'SignOut') {
		return { ...base, kind: 'operation', method: 'POST', path: '/api/auth/logout' };
	}

	if (binding.factory === 'OpenAgentChat') {
		return { ...base, kind: 'operation', method: 'POST', path: '/api/hub-home/chat' };
	}

	if (binding.factory === 'OpenTaskChat') {
		return { ...base, kind: 'operation', method: 'POST', path: '/api/tasks/:id/chat' };
	}

	if (binding.factory === 'SubmitAnswer') {
		return { ...base, kind: 'operation', method: 'POST', path: '/api/hub-home/chat' };
	}

	if (binding.factory === 'ui-local' && binding.step === 'open-native') {
		return {
			...base,
			kind: 'disabled',
			disabledReason: 'Approve on iPhone with Face ID (not available in web preview)'
		};
	}

	if (binding.factory === 'ui-local' && binding.step === 'chiefOfStaff') {
		return {
			...base,
			kind: 'disabled',
			disabledReason: 'Chief of Staff chat is not available in preview'
		};
	}

	return {
		...base,
		kind: 'disabled',
		disabledReason: `${label} is not available in preview yet`
	};
}

export function buildV7PageActionPlan(bindings: readonly V7PlanActionBinding[]): V7PageActionPlan {
	const plan: V7PageActionPlan = {
		routes: [],
		filters: [],
		localToggles: [],
		operations: [],
		disabled: []
	};
	const seen = new Set<string>();
	for (const binding of bindings) {
		if (!binding.prop || seen.has(binding.prop)) continue;
		seen.add(binding.prop);
		const classified = classifyV7Action(binding);
		if (classified.kind === 'route') plan.routes.push(classified);
		else if (classified.kind === 'filter') plan.filters.push(classified);
		else if (classified.kind === 'local-toggle') plan.localToggles.push(classified);
		else if (classified.kind === 'operation') plan.operations.push(classified);
		else plan.disabled.push({ prop: classified.prop, reason: classified.disabledReason ?? 'Not available in preview yet' });
	}
	return plan;
}
