import type {
	V7ActionKind,
	V7ClassifiedAction,
	V7PageActionPlan,
	V7PlanActionBinding
} from './v7PreviewActions.types';

export type { V7ActionKind, V7ClassifiedAction, V7PageActionPlan, V7PlanActionBinding };

const HTTP_WRITE_RE = /^(POST|PUT|PATCH|DELETE)\s+(\/\S+)$/i;

const KNOWN_FACTORY_PATHS: Record<string, string> = {
	SignOut: '/api/auth/logout',
	OpenAgentChat: '/api/hub-home/chat',
	OpenTaskChat: '/api/tasks/:id/chat',
	SubmitAnswer: '/api/hub-home/chat'
};

const DISABLED_LOCAL_REASONS: Record<string, string> = {
	'open-native': 'Approve on iPhone with Face ID (not available in web preview)',
	chiefOfStaff: 'Chief of Staff chat is not available in preview'
};

function classifyLocalAction(
	binding: V7PlanActionBinding,
	base: Pick<V7ClassifiedAction, 'prop' | 'label' | 'factory' | 'step'>
): V7ClassifiedAction | undefined {
	const propLower = binding.prop.toLowerCase();
	if (
		(binding.factory === 'ReadScheduled' || binding.factory === 'ui-local') &&
		['all', 'tracker', 'claude'].includes(propLower)
	) {
		return { ...base, kind: 'filter', filterKey: 'source', filterValue: propLower };
	}
	if (binding.factory !== 'ui-local') return undefined;
	if (binding.step === 'filter-requests' || ['pending', 'history'].includes(propLower)) {
		return { ...base, kind: 'filter', filterKey: 'status', filterValue: propLower };
	}
	if (
		binding.step === 'toggle-steps' ||
		binding.step === 'select-tab' ||
		/filter|toggle|select|tab/i.test(binding.step)
	) {
		return { ...base, kind: 'local-toggle' };
	}
	if (DISABLED_LOCAL_REASONS[binding.step]) {
		return { ...base, kind: 'disabled', disabledReason: DISABLED_LOCAL_REASONS[binding.step] };
	}
	return undefined;
}

export function classifyV7Action(binding: V7PlanActionBinding): V7ClassifiedAction {
	const label = binding.label?.trim() || binding.prop;
	const base = { prop: binding.prop, label, factory: binding.factory, step: binding.step };
	if (binding.route) return { ...base, kind: 'route', route: binding.route };

	const local = classifyLocalAction(binding, base);
	if (local) return local;

	const writeMatch = HTTP_WRITE_RE.exec(binding.apiRequest?.trim() ?? '');
	if (writeMatch) {
		return {
			...base,
			kind: 'operation',
			method: writeMatch[1].toUpperCase() as 'POST' | 'PUT' | 'PATCH' | 'DELETE',
			path: writeMatch[2]
		};
	}
	if (KNOWN_FACTORY_PATHS[binding.factory]) {
		return { ...base, kind: 'operation', method: 'POST', path: KNOWN_FACTORY_PATHS[binding.factory] };
	}
	return { ...base, kind: 'disabled', disabledReason: `${label} is not available in preview yet` };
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
