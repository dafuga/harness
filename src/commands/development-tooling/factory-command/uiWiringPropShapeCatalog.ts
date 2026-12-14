import type { HubTypeProjection } from './factoryHubRealTypes.types';
import { isCollectionProp } from './uiWiringCollections';
import type { FieldKind, FieldPropShape, WiringBinding, WiringPlan } from './uiWiringPropShapes.types';
import { parseApiRequest, typedCatalogue } from './uiWiringTypedBind';

export const isPlainObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const norm = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
const normPath = (p: string) => p.replace(/:[A-Za-z]\w*/g, ':param');

function fixtureSample(plan: WiringPlan, component: string, prop: string): unknown {
	const ordered = [...(plan.states ?? [])].sort((a, b) => (a.name === 'populated' ? -1 : b.name === 'populated' ? 1 : 0));
	let fallback: unknown;
	for (const state of ordered) {
		if (!('fixtureProps' in state) || !state.fixtureProps) continue;
		const val = state.fixtureProps[component]?.[prop];
		if (val === undefined || val === null) continue;
		if (Array.isArray(val)) {
			if (val.length > 0) return val;
			if (fallback === undefined) fallback = val;
			continue;
		}
		return val;
	}
	return fallback;
}

function fieldsFromSample(sample: unknown): Array<{ name: string; type?: string }> {
	const row = Array.isArray(sample) ? sample.find(isPlainObject) : isPlainObject(sample) ? sample : undefined;
	if (!row) return [];
	return Object.entries(row).map(([name, val]) => ({
		name,
		type: val === null ? 'null' : Array.isArray(val) ? 'array' : typeof val
	}));
}

function fieldsFromType(type: HubTypeProjection | undefined): Array<{ name: string; type?: string }> {
	if (!type) return [];
	if (type.fields.length) return type.fields.map((f) => ({ name: f.name, type: f.typeName }));
	const first = type.variants?.find((v) => v.fields.length > 0);
	return first ? first.fields.map((f) => ({ name: f.name, type: f.typeName })) : [];
}

function explorerPathForFactory(factory: string, target?: string): string | undefined {
	if (factory === 'ReadPartsOverview') return '/api/projects/:projectId/parts/overview';
	const kind = /Component/i.test(target ?? '') ? 'components' : /Factor/i.test(target ?? '') ? 'factories' : 'pages';
	if (factory === 'ReadPartsList') return `/api/projects/:projectId/parts/${kind}`;
	if (factory === 'ReadPartDetail') return `/api/projects/:projectId/parts/${kind}/:partId`;
	return undefined;
}

export function catalogueFieldShape(
	root: string | undefined,
	binding: WiringBinding,
	targetName?: string
): { kind: FieldKind; typeName?: string; fields: Array<{ name: string; type?: string }> } | undefined {
	if (!root) return undefined;
	if (binding.port === 'task' && binding.prop !== 'task') return undefined;
	if (binding.port === 'asks' && binding.prop !== 'asks' && binding.prop !== 'options') return undefined;
	const parsed = binding.apiRequest ? parseApiRequest(binding.apiRequest) : null;
	if (parsed && parsed !== 'local' && parsed.path.trim().replace(/\/+$/, '') === '/api/hub-home') return undefined;
	const fallbackPath = explorerPathForFactory(binding.factory, targetName ?? binding.component);
	const method = parsed && parsed !== 'local' ? parsed.method : fallbackPath ? 'GET' : undefined;
	const reqPath = parsed && parsed !== 'local' ? parsed.path : fallbackPath;
	if (!method || !reqPath) return undefined;
	const typed = typedCatalogue(root);
	if (!typed || 'error' in typed) return undefined;
	const ep = typed.catalogue.endpoints.find((e) => e.method === method && normPath(e.path) === normPath(reqPath));
	if (!ep) return undefined;
	const wanted = [binding.port, binding.prop].map(norm);
	const field =
		ep.response.fields.find((f) => wanted.includes(norm(f.name))) ??
		ep.response.fields
			.flatMap((f) => [...(f.type?.fields ?? []), ...(f.type?.variants?.flatMap((v) => v.fields) ?? [])])
			.find((f) => wanted.includes(norm(f.name)));
	const rawTarget = field?.type ?? ep.response;
	const target =
		rawTarget.kind === 'union'
			? (rawTarget.variants?.find((v) => v.kind === 'array' || v.kind === 'interface' || v.kind === 'object-literal') ?? rawTarget)
			: rawTarget;
	if (target.kind === 'array') {
		const elem = target.variants?.[0];
		const isSingularCard =
			/Card\.svelte$/i.test(binding.component) &&
			/^(?:task|plan|project|agent|run|request|reminder)$/i.test(binding.prop);
		return { kind: isSingularCard ? 'object' : 'array', typeName: elem?.name ?? target.name, fields: fieldsFromType(elem ?? target) };
	}
	if (target.kind === 'interface' || target.kind === 'object-literal') {
		if ((binding.port === 'screenshots' || binding.component.endsWith('/ExplorerCaptureGallery.svelte')) && binding.prop === 'items') {
			return { kind: 'array', typeName: target.name, fields: [] };
		}
		return { kind: 'object', typeName: target.name, fields: fieldsFromType(target) };
	}
	return undefined;
}

export function fieldPropShape(plan: WiringPlan, binding: WiringBinding, root?: string): FieldPropShape {
	const fromCat = catalogueFieldShape(root, binding);
	const sample = fixtureSample(plan, binding.component, binding.prop);
	const sampleKind: FieldKind | undefined = Array.isArray(sample)
		? 'array'
		: isPlainObject(sample)
			? 'object'
			: undefined;
	const kind: FieldKind =
		fromCat?.kind ?? sampleKind ?? (isCollectionProp(plan.target, binding.prop) ? 'array' : 'scalar');
	const fields = fromCat?.fields.length ? fromCat.fields : fieldsFromSample(sample);
	return {
		component: binding.component,
		prop: binding.prop,
		kind,
		...(fromCat?.typeName ? { typeName: fromCat.typeName } : {}),
		fields
	};
}

const CHILD_ROW_PROP_MATCH: Record<string, string[]> = {
	agent: ['agents'],
	project: ['projects'],
	task: ['tasks'],
	plan: ['plans'],
	plans: ['plans'],
	cards: ['tasks']
};

export function resolvedRowShape(
	root: string | undefined,
	binding: WiringBinding,
	allBindings: readonly WiringBinding[],
	targetName?: string
): { kind: 'array' | 'object'; typeName?: string; fields: Array<{ name: string; type?: string }> } | undefined {
	const direct = catalogueFieldShape(root, binding, targetName);
	if (direct && direct.kind !== 'scalar' && (direct.fields.length > 0 || direct.kind === 'array'))
		return direct as { kind: 'array' | 'object'; typeName?: string; fields: Array<{ name: string; type?: string }> };
	if (binding.factory !== 'ui-local') return undefined;
	const parents = CHILD_ROW_PROP_MATCH[binding.prop];
	if (!parents) return undefined;
	const parentBinding = allBindings.find((b) => b.kind === 'field' && parents.includes(b.prop) && b.apiRequest && b.apiRequest !== 'local only');
	const parentShape = parentBinding ? catalogueFieldShape(root, parentBinding) : undefined;
	if (!parentShape || !parentShape.fields.length) return undefined;
	const kind = binding.prop === 'plans' || binding.prop === 'cards' ? 'array' : 'object';
	return { kind, typeName: parentShape.typeName, fields: parentShape.fields };
}

export function nonScalarFieldKinds(plan: WiringPlan, component: string): Map<string, 'array' | 'object'> {
	const out = new Map<string, 'array' | 'object'>();
	for (const binding of plan.bindings) {
		if (binding.component !== component || binding.kind !== 'field') continue;
		const shape = fieldPropShape(plan, binding);
		if (shape.kind === 'array' || shape.kind === 'object') out.set(binding.prop, shape.kind);
	}
	return out;
}
