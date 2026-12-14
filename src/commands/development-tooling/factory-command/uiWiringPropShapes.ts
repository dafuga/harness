// @harness-uid u_kw7hf3onif
import { catalogFixturePropShapeIssues } from './uiWiringCatalogPropShapes';
import { isPlainObject, resolvedRowShape } from './uiWiringPropShapeCatalog';
import type { WiringPlan } from './uiWiringPropShapes.types';
import { typedCatalogue } from './uiWiringTypedBind';

export type { FieldKind, FieldPropShape } from './uiWiringPropShapes.types';
export { fieldPropShape, nonScalarFieldKinds } from './uiWiringPropShapeCatalog';
export {
	exampleFieldMarkup,
	operationRowShapesPrompt,
	perFileOwnershipSection,
	propShapesPromptSection
} from './uiWiringPropShapePrompts';

const ISO_TIMESTAMP_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/;
const EXPECTED_LIST_KIND: Record<string, string> = {
	projectpages: 'page',
	projectcomponents: 'component',
	projectfactories: 'factory'
};
const IMAGE_SOURCE_KEY_RE = /^(?:src|url|imageUrl|dataUrl|sha256|path|srcSet)$/i;
const IMAGE_SOURCE_VAL_RE = /^(?:\/|https?:\/\/|data:image\/)/i;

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
			issues.push(`Operation ${binding.factory}.${binding.step} cannot bind to the /api/hub-home snapshot for ${target}; bind to the operation's own small endpoint`);
			continue;
		}
		if (hasCat && isReadOp && (!binding.apiRequest || binding.apiRequest.trim() === 'local only')) {
			issues.push(`Read operation ${binding.factory}.${binding.step} for ${target} uses "local only" instead of a proved GET endpoint in the Hub API catalogue`);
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
		const isScreenshotProp = binding.port === 'screenshots' || /^(?:screenshots|previews?|items)$/i.test(binding.prop);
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
					if (allowed.size) checkRowKeys(item, allowed, { state: state.name, target, typeName }, issues);
					const itemKind = typeof item.kind === 'string' ? item.kind.toLowerCase() : typeof item.type === 'string' ? item.type.toLowerCase() : undefined;
					if (expectedKind && itemKind && ['page', 'component', 'factory'].includes(itemKind) && itemKind !== expectedKind)
						issues.push(`State "${state.name}" fixtureProps "${target}" contains ${itemKind} item on ${plan.target} (expected only ${expectedKind} items)`);
				}
				if (isPopulated && expectedKind === 'component' && allowed.has('preview') && !val.some(hasRecordedPreview)) {
					issues.push(`State "populated" fixtureProps "${target}" must include at least one ${expectedKind} with a real ExplorerRecordedPreview ({ scenario, state, viewport }), not all preview: null`);
				}
			} else if (Array.isArray(val)) {
				issues.push(`State "${state.name}" fixtureProps "${target}" must be a single ${typeName} object, not an array`);
			} else if (allowed.size && isPlainObject(val)) {
				checkRowKeys(val, allowed, { state: state.name, target, typeName }, issues);
			}
		}
	}
	issues.push(...catalogFixturePropShapeIssues(root, plan));
	return [...new Set(issues)];
}
