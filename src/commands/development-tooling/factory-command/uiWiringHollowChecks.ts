// @harness-uid u_kw7hf3onif
import type { AST } from 'svelte/compiler';
import type { HollowBinding } from './uiWiringHollowChecks.types';

export type { HollowBinding };

const ROUTE_PARAM_HREF_RE = /\/:([A-Za-z]\w*)\b/;
const SAMPLE_DESIGN_TEXT_RE =
	/\b(?:Harness\s+Hub\s*·\s*[A-Z][a-z]+|Astra|Harbor\s+Console|Northwind\s+Studio|Beacon\s+Portal|Cascade\s+Docs|Kestrel\s+Analytics|Meadow\s+Billing|Sam\s+Rivera|Alex\s+Rivera|sam@example\.com|owner@example\.com)\b/;

function walkNodes(value: unknown, visit: (node: Record<string, unknown>) => void): void {
	if (!value || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (const item of value) walkNodes(item, visit);
		return;
	}
	const rec = value as Record<string, unknown>;
	visit(rec);
	for (const [k, v] of Object.entries(rec)) {
		if (!['loc', 'metadata', 'parent'].includes(k)) walkNodes(v, visit);
	}
}

function hasDynamicReference(expr: unknown): boolean {
	if (!expr || typeof expr !== 'object') return false;
	if (Array.isArray(expr)) return expr.some(hasDynamicReference);
	const rec = expr as Record<string, unknown>;
	if (rec.type === 'Identifier' || rec.type === 'MemberExpression') return true;
	if (rec.type === 'Property') {
		return (
			(rec.computed === true && hasDynamicReference(rec.key)) ||
			hasDynamicReference(rec.value)
		);
	}
	for (const [k, v] of Object.entries(rec)) {
		if (['loc', 'metadata', 'parent'].includes(k)) continue;
		if (hasDynamicReference(v)) return true;
	}
	return false;
}

function isEmptyCallback(expr: unknown): boolean {
	if (!expr || typeof expr !== 'object') return false;
	const rec = expr as Record<string, unknown>;
	if (rec.type !== 'ArrowFunctionExpression' && rec.type !== 'FunctionExpression') return false;
	const body = rec.body as Record<string, unknown> | undefined;
	return body?.type === 'BlockStatement' && Array.isArray(body.body) && body.body.length === 0;
}

function isStaticOrEmptyAttr(attr: Record<string, unknown>): boolean {
	const val = attr.value;
	if (val === true) return false;
	if (Array.isArray(val)) {
		if (val.length === 0) return true;
		return val.every((part) => (part as { type?: string }).type === 'Text');
	}
	if (val && typeof val === 'object' && (val as { type?: string }).type === 'ExpressionTag') {
		const expr = (val as { expression?: unknown }).expression;
		return isEmptyCallback(expr) || !hasDynamicReference(expr);
	}
	return false;
}

function isIndexZeroComparison(expr: unknown): boolean {
	if (!expr || typeof expr !== 'object') return false;
	const rec = expr as Record<string, unknown>;
	if (rec.type !== 'BinaryExpression' || (rec.operator !== '===' && rec.operator !== '==')) {
		return false;
	}
	const left = rec.left as Record<string, unknown> | undefined;
	const right = rec.right as Record<string, unknown> | undefined;
	const isZero = (n?: Record<string, unknown>) => n?.type === 'Literal' && n.value === 0;
	const isIdx = (n?: Record<string, unknown>) =>
		n?.type === 'Identifier' && /(?:^i$|index|idx)/i.test(String(n.name ?? ''));
	return (isIdx(left) && isZero(right)) || (isZero(left) && isIdx(right));
}

function attrTextLiteral(el: Record<string, unknown>, name: string): string | undefined {
	const attrs = (el.attributes as Array<Record<string, unknown>> | undefined) ?? [];
	const attr = attrs.find((a) => a.type === 'Attribute' && a.name === name);
	if (!attr || !Array.isArray(attr.value) || attr.value.length !== 1) return undefined;
	const part = attr.value[0] as { type?: string; data?: string };
	return part.type === 'Text' ? part.data : undefined;
}

function buildChildBindingMaps(
	path: string,
	bindings: readonly HollowBinding[],
	remoteReadBindings: readonly HollowBinding[]
) {
	const remoteChildProps = new Map<string, Set<string>>();
	for (const b of remoteReadBindings) {
		if (b.component === path) continue;
		const compName = (b.component.split('/').pop() ?? b.component).replace(/\.svelte$/, '');
		const set = remoteChildProps.get(compName) ?? new Set<string>();
		set.add(b.prop);
		remoteChildProps.set(compName, set);
	}
	const childActionProps = new Map<string, Set<string>>();
	for (const b of bindings) {
		if (b.kind !== 'action' || b.component === path) continue;
		if (b.factory === 'ui-local' && /^(?:toggle|expand|collapse)/i.test(b.prop)) continue;
		const compName = (b.component.split('/').pop() ?? b.component).replace(/\.svelte$/, '');
		const set = childActionProps.get(compName) ?? new Set<string>();
		set.add(b.prop);
		childActionProps.set(compName, set);
	}
	return { remoteChildProps, childActionProps };
}

function checkComponentBoundProps(
	compName: string,
	attrs: Array<Record<string, unknown>>,
	boundProps: Set<string> | undefined,
	issues: string[]
): void {
	if (!boundProps) return;
	for (const attr of attrs) {
		if (attr.type === 'Attribute' && typeof attr.name === 'string' && boundProps.has(attr.name) && isStaticOrEmptyAttr(attr)) {
			issues.push(
				`Child <${compName}> bound prop "${attr.name}" receives a static/empty literal instead of dynamic data; pass the page's data prop (e.g. ${attr.name}={...}).`
			);
		}
	}
}

function checkComponentNode(
	node: Record<string, unknown>,
	isPage: boolean,
	declaredProps: ReadonlySet<string>,
	remoteChildProps: Map<string, Set<string>>,
	childActionProps: Map<string, Set<string>>,
	issues: string[]
): void {
	const compName = String(node.name ?? '');
	const attrs = (node.attributes as Array<Record<string, unknown>> | undefined) ?? [];
	checkComponentBoundProps(compName, attrs, remoteChildProps.get(compName), issues);
	const actionProps = isPage ? childActionProps.get(compName) : undefined;
	for (const act of actionProps ?? []) {
		if (!declaredProps.has(act)) {
			issues.push(
				`Page renders <${compName}> with planned action "${act}" but does not declare "${act}" in $props(); declare ${act} in $props() and pass ${act}={${act}} to <${compName}>.`
			);
		}
		const passed = attrs.find((a) => a.type === 'Attribute' && a.name === act);
		if (!passed || isStaticOrEmptyAttr(passed)) {
			issues.push(
				`Child <${compName}> planned action "${act}" is omitted or empty; pass the page's "${act}" prop (e.g. <${compName} ${act}={${act}} />).`
			);
		}
	}
}

function checkTemplateNode(node: Record<string, unknown>, issues: string[]): void {
	if (node.type === 'RegularElement' && node.name === 'a') {
		const href = attrTextLiteral(node, 'href');
		const paramMatch = href ? ROUTE_PARAM_HREF_RE.exec(href) : null;
		if (href && paramMatch) {
			issues.push(
				`Anchor href "${href}" contains an unexpanded route parameter ":${paramMatch[1]}"; build the URL dynamically from the record id (e.g. href={\`/.../\${encodeURIComponent(row.id)}\`}).`
			);
		}
	}
	if (node.type === 'Text' && typeof node.data === 'string') {
		const sampleMatch = node.data.trim() ? SAMPLE_DESIGN_TEXT_RE.exec(node.data.trim()) : null;
		if (sampleMatch) {
			issues.push(
				`Template renders hardcoded design sample text ("${sampleMatch[0]}"); bind it to a dynamic data prop instead of copying sample text from the design.`
			);
		}
	}
	if (node.type === 'ClassDirective' && node.name === 'is-selected' && isIndexZeroComparison(node.expression)) {
		issues.push(
			`Selection class "is-selected" is hardcoded to index 0; bind selection to a reactive $state variable updated on user interaction.`
		);
	}
}

/**
 * Refuse hollow generated Svelte pages/components:
 * (a) Page declares no $props() data prop even though the plan reads remote operations.
 * (b) Child component's remote-operation-bound prop receives a static/empty literal.
 * (c) Anchor href contains an unexpanded ':param' route template.
 * (d) Hardcoded design sample text or fixed `class:is-selected={index === 0}`.
 */
export function checkHollowUiSource(params: {
	path: string;
	fragment: AST.Fragment;
	declaredProps: ReadonlySet<string>;
	bindings: readonly HollowBinding[];
	issues: string[];
}): void {
	const { path, fragment, declaredProps, bindings, issues } = params;
	const isPage = path.includes('/pages/');
	const remoteReadBindings = bindings.filter(
		(b) => b.kind === 'field' && b.factory !== 'ui-local' && b.factory !== 'route'
	);
	if (isPage && remoteReadBindings.length > 0 && declaredProps.size === 0) {
		const ops = [...new Set(remoteReadBindings.map((b) => b.factory))].join(', ');
		issues.push(
			`Page plan reads ${ops} but declares no data props in $props(); declare the page's data prop(s) and pass them to child components.`
		);
	}
	const { remoteChildProps, childActionProps } = buildChildBindingMaps(path, bindings, remoteReadBindings);
	walkNodes(fragment, (node) => {
		if (node.type === 'Component') {
			checkComponentNode(node, isPage, declaredProps, remoteChildProps, childActionProps, issues);
		}
		checkTemplateNode(node, issues);
	});
}
