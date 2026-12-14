// @harness-uid u_kw7hf3onif
import type { z } from 'zod';
import type { HubTypeProjection } from './factoryHubRealTypes.types';
import { isCollectionProp } from './uiWiringCollections';
import type { wiring } from './uiWiringPlan';
import { parseApiRequest, typedCatalogue } from './uiWiringTypedBind';
import { catalogFixturePropShapeIssues } from './uiWiringCatalogPropShapes';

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
const normPath = (p: string) => p.replace(/:[A-Za-z]\w*/g, ':param');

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

function explorerPathForFactory(factory: string, target?: string): string | undefined {
	if (factory === 'ReadPartsOverview') return '/api/projects/:projectId/parts/overview';
	const kind = /Component/i.test(target ?? '') ? 'components' : /Factor/i.test(target ?? '') ? 'factories' : 'pages';
	if (factory === 'ReadPartsList') return `/api/projects/:projectId/parts/${kind}`;
	if (factory === 'ReadPartDetail') return `/api/projects/:projectId/parts/${kind}/:partId`;
	return undefined;
}

function catalogueFieldShape(
	root: string | undefined,
	binding: Binding,
	targetName?: string
): { kind: FieldKind; typeName?: string; fields: Array<{ name: string; type?: string }> } | undefined {
	if (!root) return undefined;
	if (binding.port === 'task' && binding.prop !== 'task') return undefined;
	if (binding.port === 'asks' && binding.prop !== 'asks' && binding.prop !== 'options') return undefined;
	const parsed = binding.apiRequest ? parseApiRequest(binding.apiRequest) : null;
	if (parsed && parsed !== 'local' && parsed.path.trim().replace(/\/+$/, '') === '/api/hub-home')
		return undefined;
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
			.flatMap((f) => [
				...(f.type?.fields ?? []),
				...(f.type?.variants?.flatMap((v) => v.fields) ?? [])
			])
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
		return {
			kind: isSingularCard ? 'object' : 'array',
			typeName: elem?.name ?? target.name,
			fields: fieldsFromType(elem ?? target)
		};
	}
	if (target.kind === 'interface' || target.kind === 'object-literal') {
		if (
			(binding.port === 'screenshots' || binding.component.endsWith('/ExplorerCaptureGallery.svelte')) &&
			binding.prop === 'items'
		)
			return { kind: 'array', typeName: target.name, fields: [] };
		return { kind: 'object', typeName: target.name, fields: fieldsFromType(target) };
	}
	return undefined;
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

function resolvedRowShape(
	root: string | undefined,
	binding: Binding,
	allBindings: readonly Binding[],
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

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;

function checkRowKeys(
	row: Record<string, unknown>,
	allowed: Set<string>,
	ctx: { state: string; target: string; typeName: string },
	issues: string[]
): void {
	for (const [key, val] of Object.entries(row)) {
		if (!allowed.has(key)) {
			issues.push(
				`State "${ctx.state}" fixtureProps "${ctx.target}" has unknown ${ctx.typeName} field "${key}" (allowed: ${[...allowed].join(', ')})`
			);
		} else if (/(?:At|Timestamp)$/.test(key) && typeof val === 'string' && val.trim() && !ISO_TIMESTAMP_RE.test(val.trim())) {
			issues.push(
				`State "${ctx.state}" fixtureProps "${ctx.target}" field "${key}" must be an ISO-8601 timestamp (e.g. "2026-12-13T09:00:00.000Z"), got "${val}"`
			);
		}
	}
}

function hasRecordedPreview(item: unknown): boolean {
	if (!isPlainObject(item) || !isPlainObject(item.preview)) return false;
	const { scenario, state, viewport } = item.preview;
	return typeof scenario === 'string' && scenario.trim().length > 0 && typeof state === 'string' && state.trim().length > 0 && typeof viewport === 'string' && viewport.trim().length > 0;
}

const EXPECTED_LIST_KIND: Record<string, string> = {
	projectpages: 'page',
	projectcomponents: 'component',
	projectfactories: 'factory'
};
const IMAGE_SOURCE_KEY_RE = /^(?:src|url|imageUrl|dataUrl|sha256|path|srcSet)$/i;
const IMAGE_SOURCE_VAL_RE = /^(?:\/|https?:\/\/|data:image\/)/i;

function hasImageSource(value: unknown): boolean {
	if (typeof value === 'string') return IMAGE_SOURCE_VAL_RE.test(value.trim());
	if (Array.isArray(value)) return value.some(hasImageSource);
	if (!isPlainObject(value)) return false;
	for (const [k, v] of Object.entries(value)) {
		if (IMAGE_SOURCE_KEY_RE.test(k) && typeof v === 'string' && v.trim().length > 0) return true;
		if (typeof v === 'object' && v !== null && hasImageSource(v)) return true;
	}
	return false;
}

/** Reject state.fixtureProps rows/objects containing fields absent from the bound operation's typed result. */
export function fixtureRowShapeIssues(
	root: string,
	plan: Pick<WiringPlan, 'bindings' | 'states'> & { target?: string }
): string[] {
	const issues: string[] = [];
	const hasCat = Boolean(typedCatalogue(root));
	const expectedKind = plan.target
		? EXPECTED_LIST_KIND[plan.target.trim().replace(/^Hub/, '').replace(/Page$/, '').toLowerCase()]
		: undefined;
	for (const binding of plan.bindings) {
		if (binding.kind !== 'field') continue;
		const target = `${binding.component}.${binding.prop}`;
		const isReadOp =
			binding.factory !== 'ui-local' &&
			binding.factory !== 'route' &&
			/^(?:Read|List)[A-Z]/.test(binding.factory);
		if (binding.apiRequest && /^(?:GET|POST)\s+\/api\/hub-home\/?$/i.test(binding.apiRequest.trim())) {
			issues.push(
				`Operation ${binding.factory}.${binding.step} cannot bind to the /api/hub-home snapshot for ${target}; bind to the operation's own small endpoint`
			);
			continue;
		}
		if (hasCat && isReadOp && (!binding.apiRequest || binding.apiRequest.trim() === 'local only')) {
			issues.push(
				`Read operation ${binding.factory}.${binding.step} for ${target} uses "local only" instead of a proved GET endpoint in the Hub API catalogue`
			);
		}
		const shape = resolvedRowShape(root, binding, plan.bindings, plan.target);
		const isRemoteOp =
			binding.factory !== 'ui-local' &&
			binding.factory !== 'route' &&
			(Boolean(binding.apiRequest && binding.apiRequest !== 'local only') || isReadOp) &&
			!(binding.port === 'task' && binding.prop !== 'task') &&
			!(binding.port === 'asks' && binding.prop !== 'asks' && binding.prop !== 'options');
		if (!shape) {
			if (hasCat && isRemoteOp) {
				issues.push(`Operation ${binding.factory}.${binding.step} (${binding.apiRequest ?? 'local only'}) has no resolved typed result shape for ${target}`);
			}
			continue;
		}
		const allowed = new Set(shape.fields.map((f) => f.name));
		const typeName = shape.typeName ?? 'row';
		const isScreenshotProp =
			binding.port === 'screenshots' || /^(?:screenshots|previews?|items)$/i.test(binding.prop);
		for (const state of plan.states) {
			if (!('fixtureProps' in state) || !state.fixtureProps) continue;
			const val = state.fixtureProps[binding.component]?.[binding.prop];
			if (val === undefined || val === null) continue;
			const isPopulated = state.name.trim().toLowerCase() === 'populated';
			if (isPopulated && isScreenshotProp && !hasImageSource(val))
				issues.push(`State "populated" fixtureProps "${target}" must include a real image source (src/url/sha256/path), not a placeholder`);
			if (shape.kind === 'array') {
				if (!Array.isArray(val)) {
					issues.push(`State "${state.name}" fixtureProps "${target}" must be an array of ${typeName}`);
					continue;
				}
				if (isPopulated && val.length === 0) {
					issues.push(`State "populated" fixtureProps "${target}" must be a non-empty array of ${typeName}`);
					continue;
				}
				for (const item of val) {
					if (!isPlainObject(item)) continue;
					if (allowed.size)
						checkRowKeys(item, allowed, { state: state.name, target, typeName }, issues);
					const itemKind = typeof item.kind === 'string' ? item.kind.toLowerCase() : typeof item.type === 'string' ? item.type.toLowerCase() : undefined;
					if (expectedKind && itemKind && ['page', 'component', 'factory'].includes(itemKind) && itemKind !== expectedKind)
						issues.push(`State "${state.name}" fixtureProps "${target}" contains ${itemKind} item on ${plan.target} (expected only ${expectedKind} items)`);
				}
				if (isPopulated && expectedKind === 'component' && allowed.has('preview') && !val.some(hasRecordedPreview)) {
					issues.push(
						`State "populated" fixtureProps "${target}" must include at least one ${expectedKind} with a real ExplorerRecordedPreview ({ scenario, state, viewport }), not all preview: null`
					);
				}
			} else if (Array.isArray(val)) {
				issues.push(
					`State "${state.name}" fixtureProps "${target}" must be a single ${typeName} object, not an array`
				);
			} else if (allowed.size && isPlainObject(val)) {
				checkRowKeys(val, allowed, { state: state.name, target, typeName }, issues);
			}
		}
	}
	issues.push(...catalogFixturePropShapeIssues(root, plan));
	return [...new Set(issues)];
}

/** Prompt section listing exact typed row fields for every operation-backed binding during infer-data. */
export function operationRowShapesPrompt(root: string, bindings: readonly Binding[]): string {
	const rows = bindings
		.filter((b) => b.kind === 'field' && !(/PageHeading\.svelte$/i.test(b.component) && b.prop === 'title'))
		.map((b) => {
			const shape = resolvedRowShape(root, b, bindings);
			return shape
				? {
						component: b.component,
						prop: b.prop,
						kind: shape.kind,
						typeName: shape.typeName,
						allowedFields: shape.fields.map((f) => f.name),
						fieldTypes: Object.fromEntries(shape.fields.map((f) => [f.name, f.type]))
					}
				: undefined;
		})
		.filter((r): r is NonNullable<typeof r> => Boolean(r));
	if (!rows.length) return '';
	return (
		'Typed operation row shapes (every fixtureProps row/object for these props MUST use ONLY the exact allowedFields listed below; when kind is "object" such as a single-row card component prop, fixtureProps MUST be one JSON object {...} and NEVER an array [...]; unknown or invented fields are rejected): ' +
		JSON.stringify(rows)
	);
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

function hasNullFixture(plan: WiringPlan, component: string, prop: string): boolean {
	for (const st of plan.states ?? []) {
		if ('notApplicable' in st || !st.fixtureProps) continue;
		const propsObj = st.fixtureProps[component];
		if (propsObj && typeof propsObj === 'object' && (propsObj as Record<string, unknown>)[prop] === null) {
			return true;
		}
	}
	return false;
}

export function propShapesPromptSection(plan: WiringPlan, root?: string): string {
	const shapes = plan.bindings
		.filter((b) => b.kind === 'field')
		.map((b) => {
			const s = fieldPropShape(plan, b, root);
			if (s.kind === 'scalar') return s;
			if (!hasNullFixture(plan, s.component, s.prop)) return s;
			const baseType = s.typeName ?? (s.kind === 'array' ? 'unknown[]' : 'Record<string, unknown>');
			const typeName = /\|\s*null\b/.test(baseType) ? baseType : `${baseType} | null`;
			return { ...s, typeName, nullable: true };
		})
		.filter((s) => s.kind !== 'scalar');
	if (!shapes.length) return '';
	return (
		'Non-scalar field shapes (use these exact row/object field names from the typed operation result and state fixtures; when typeName includes "| null" or nullable is true, declare "| null" in $props() and render a visible empty-state sentence when null; never render an array or object prop directly as {propName}): ' +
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

export function perFileOwnershipSection(plan: WiringPlan, reusedPaths?: ReadonlySet<string>): string {
	const all = [...new Set(plan.bindings.map((b) => b.component))];
	const writable = all.filter((path) => !reusedPaths?.has(path));
	const reused = all.filter((path) => reusedPaths?.has(path));
	if (!writable.length && !reused.length) return '';
	const lines = writable.map((path) => {
		const rows = plan.bindings.filter((b) => b.component === path);
		const fields = [...new Set(rows.filter((b) => b.kind === 'field').map((b) => b.prop))];
		const actions = [...new Set(rows.filter((b) => b.kind === 'action').map((b) => b.prop))];
		const routes = [...new Set(rows.filter((b) => b.kind === 'route').map((b) => b.route ?? b.step))];
		return `- ${path}: fields=[${fields.join(', ')}], actions=[${actions.join(', ')}], routes=[${routes.join(', ')}]`;
	});
	if (reused.length) {
		lines.push(
			`Reused read-only catalog components (DO NOT include these files in ui-part-code; import and call them with their exact props shown below): ${reused.join(', ')}`
		);
	}
	return [
		'Per-file prop ownership (EXACT planned props for each writable file; never mix props between files — for reused catalog components with a pinned existing API, also keep all pinned $props() names, types and static defaults alongside these planned props):',
		...lines
	].join('\n');
}
