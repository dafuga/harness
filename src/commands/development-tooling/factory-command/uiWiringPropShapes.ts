// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { HubTypeProjection } from './factoryHubRealTypes.types';
import { isCollectionProp } from './uiWiringCollections';
import type { wiring } from './uiWiringPlan';
import { parseApiRequest, typedCatalogue } from './uiWiringTypedBind';

export type FieldKind = 'scalar' | 'array' | 'object';

export interface FieldPropShape {
	component: string;
	prop: string;
	kind: FieldKind;
	typeName?: string;
	fields: Array<{ name: string; type?: string }>;
}

type WiringPlan = z.infer<typeof wiring>;
type Binding = WiringPlan['bindings'][number];

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
	typeof v === 'object' && v !== null && !Array.isArray(v);
const norm = (s: string) => s.replace(/[^A-Za-z0-9]/g, '').toLowerCase();

function fixtureSample(plan: WiringPlan, component: string, prop: string): unknown {
	const ordered = [...plan.states].sort((a, b) => (a.name === 'populated' ? -1 : b.name === 'populated' ? 1 : 0));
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

function catalogueFieldShape(
	root: string | undefined,
	binding: Binding
): { kind: FieldKind; typeName?: string; fields: Array<{ name: string; type?: string }> } | undefined {
	if (!root || !binding.apiRequest) return undefined;
	const parsed = parseApiRequest(binding.apiRequest);
	if (!parsed || parsed === 'local') return undefined;
	const typed = typedCatalogue(root);
	if (!typed || 'error' in typed) return undefined;
	const ep = typed.catalogue.endpoints.find((e) => e.method === parsed.method && e.path === parsed.path);
	if (!ep) return undefined;
	const wanted = [binding.port, binding.prop].map(norm);
	const field = ep.response.fields.find((f) => wanted.includes(norm(f.name)));
	const target = field?.type ?? ep.response;
	if (target.kind === 'array') {
		const elem = target.variants?.[0];
		return { kind: 'array', typeName: elem?.name ?? target.name, fields: fieldsFromType(elem ?? target) };
	}
	if (target.kind === 'interface' || target.kind === 'object-literal') {
		return { kind: 'object', typeName: target.name, fields: fieldsFromType(target) };
	}
	return undefined;
}

function mergeFields(
	primary: Array<{ name: string; type?: string }>,
	secondary: Array<{ name: string; type?: string }>
): Array<{ name: string; type?: string }> {
	const seen = new Set(primary.map((f) => f.name));
	return [...primary, ...secondary.filter((f) => !seen.has(f.name))];
}

export function fieldPropShape(plan: WiringPlan, binding: Binding, root?: string): FieldPropShape {
	const fromCat = catalogueFieldShape(root, binding);
	const sample = fixtureSample(plan, binding.component, binding.prop);
	const sampleKind: FieldKind | undefined = Array.isArray(sample)
		? 'array'
		: isPlainObject(sample)
			? 'object'
			: undefined;
	const kind: FieldKind =
		fromCat?.kind ?? sampleKind ?? (isCollectionProp(plan.target, binding.prop) ? 'array' : 'scalar');
	const fields = mergeFields(fromCat?.fields ?? [], fieldsFromSample(sample));
	return {
		component: binding.component,
		prop: binding.prop,
		kind,
		...(fromCat?.typeName ? { typeName: fromCat.typeName } : {}),
		fields
	};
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

export function propShapesPromptSection(plan: WiringPlan, root?: string): string {
	const shapes = plan.bindings
		.filter((b) => b.kind === 'field')
		.map((b) => fieldPropShape(plan, b, root))
		.filter((s) => s.kind !== 'scalar');
	if (!shapes.length) return '';
	return (
		'Non-scalar field shapes (use these exact row/object field names from the typed operation result and state fixtures; never render an array or object prop directly as {propName}): ' +
		JSON.stringify(shapes)
	);
}

export function exampleFieldMarkup(shape: FieldPropShape, attrProp: string): string {
	const first = shape.fields.find((f) => f.name !== 'id')?.name ?? shape.fields[0]?.name ?? 'name';
	if (shape.kind === 'array') {
		const key = shape.fields.some((f) => f.name === 'id') ? ' (row.id)' : '';
		return `<ul data-field="${attrProp}">{#each ${shape.prop} as row${key}}<li>{row.${first}}</li>{/each}</ul>`;
	}
	if (shape.kind === 'object') {
		return `<div data-field="${attrProp}"><span>{${shape.prop}.${first}}</span></div>`;
	}
	return `<span data-field="${attrProp}">{${shape.prop}}</span>`;
}

export function perFileOwnershipSection(plan: WiringPlan): string {
	const paths = [...new Set(plan.bindings.map((b) => b.component))];
	if (!paths.length) return '';
	const lines = paths.map((path) => {
		const rows = plan.bindings.filter((b) => b.component === path);
		const fields = [...new Set(rows.filter((b) => b.kind === 'field').map((b) => b.prop))];
		const actions = [...new Set(rows.filter((b) => b.kind === 'action').map((b) => b.prop))];
		const routes = [...new Set(rows.filter((b) => b.kind === 'route').map((b) => b.route ?? b.step))];
		return `- ${path}: fields=[${fields.join(', ')}], actions=[${actions.join(', ')}], routes=[${routes.join(', ')}]`;
	});
	return [
		'Per-file prop ownership (EXACT props for each file; destructure and bind ONLY the props listed for that file — never mix props between files or add unplanned props from older versions):',
		...lines
	].join('\n');
}
