import { fieldPropShape, resolvedRowShape } from './uiWiringPropShapeCatalog';
import type { FieldPropShape, WiringBinding, WiringPlan } from './uiWiringPropShapes.types';

/** Prompt section listing exact typed row fields for every operation-backed binding during infer-data. */
export function operationRowShapesPrompt(root: string, bindings: readonly WiringBinding[]): string {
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
