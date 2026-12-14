import type { AST } from 'svelte/compiler';
import { canonicalComponentPath } from './uiWiringComposition';
import { reference } from './uiWiringSourceAst';
import type { UiWiringPlan } from './uiWiringSource.types';

const SKIP_KEYS = new Set(['loc', 'metadata', 'parent']);

export const ALLOWED_GLOBALS = new Set([
	'undefined',
	'NaN',
	'Infinity',
	'encodeURIComponent',
	'decodeURIComponent',
	'Math',
	'Number',
	'String',
	'Boolean',
	'Array',
	'Object',
	'JSON',
	'Date',
	'Intl'
]);

export function collectPatternNames(
	pattern: unknown,
	bound: Set<string>,
	props: ReadonlySet<string>,
	outerVars: ReadonlySet<string>,
	issues: string[]
) {
	if (!pattern || typeof pattern !== 'object') return;
	const node = pattern as Record<string, unknown>;
	if (node.type === 'Identifier' && typeof node.name === 'string') {
		bound.add(node.name);
		return;
	}
	if (node.type === 'AssignmentPattern') {
		collectPatternNames(node.left, bound, props, outerVars, issues);
		checkExprIdentifiers(node.right, props, outerVars, issues);
		return;
	}
	if (node.type === 'RestElement') {
		collectPatternNames(node.argument, bound, props, outerVars, issues);
		return;
	}
	if (node.type === 'ArrayPattern' && Array.isArray(node.elements)) {
		for (const el of node.elements) collectPatternNames(el, bound, props, outerVars, issues);
		return;
	}
	if (node.type === 'ObjectPattern' && Array.isArray(node.properties)) {
		for (const prop of node.properties as Array<Record<string, unknown>>) {
			if (prop.type === 'RestElement') {
				collectPatternNames(prop.argument, bound, props, outerVars, issues);
			} else if (prop.type === 'Property') {
				if (prop.computed === true) checkExprIdentifiers(prop.key, props, outerVars, issues);
				collectPatternNames(prop.value, bound, props, outerVars, issues);
			}
		}
	}
}

export function checkExprIdentifiers(
	expr: unknown,
	props: ReadonlySet<string>,
	eachVars: ReadonlySet<string>,
	issues: string[]
) {
	if (!expr || typeof expr !== 'object') return;
	if (Array.isArray(expr)) {
		for (const item of expr) checkExprIdentifiers(item, props, eachVars, issues);
		return;
	}
	const node = expr as Record<string, unknown>;
	if (node.type === 'ArrowFunctionExpression' || node.type === 'FunctionExpression') {
		const next = new Set(eachVars);
		const params = Array.isArray(node.params) ? node.params : [];
		for (const param of params) collectPatternNames(param, next, props, eachVars, issues);
		checkExprIdentifiers(node.body, props, next, issues);
		return;
	}
	if (node.type === 'Identifier' && typeof node.name === 'string') {
		if (!props.has(node.name) && !eachVars.has(node.name) && !ALLOWED_GLOBALS.has(node.name)) {
			issues.push(`Undeclared identifier ${node.name} (not in $props() or enclosing #each; would throw ReferenceError at mount)`);
		}
		return;
	}
	if (node.type === 'MemberExpression') {
		checkExprIdentifiers(node.object, props, eachVars, issues);
		if (node.computed === true) checkExprIdentifiers(node.property, props, eachVars, issues);
		return;
	}
	if (node.type === 'Property') {
		if (node.computed === true) checkExprIdentifiers(node.key, props, eachVars, issues);
		checkExprIdentifiers(node.value, props, eachVars, issues);
		return;
	}
	for (const [k, item] of Object.entries(node)) {
		if (!SKIP_KEYS.has(k)) checkExprIdentifiers(item, props, eachVars, issues);
	}
}

export function checkTemplateScope(fragment: AST.Fragment, props: ReadonlySet<string>, issues: string[]) {
	const visit = (value: unknown, eachVars: Set<string>) => {
		if (!value || typeof value !== 'object') return;
		if (Array.isArray(value)) {
			for (const item of value) visit(item, eachVars);
			return;
		}
		const node = value as Record<string, unknown>;
		if (node.type === 'EachBlock') {
			checkExprIdentifiers(node.expression, props, eachVars, issues);
			const next = new Set(eachVars);
			if (node.context) collectPatternNames(node.context, next, props, eachVars, issues);
			if (typeof node.index === 'string' && node.index) next.add(node.index);
			checkExprIdentifiers(node.key, props, next, issues);
			visit(node.body, next);
			visit(node.fallback, eachVars);
			return;
		}
		if (node.type === 'IfBlock') {
			checkExprIdentifiers(node.test, props, eachVars, issues);
			visit(node.consequent, eachVars);
			visit(node.alternate, eachVars);
			return;
		}
		if (node.type === 'ExpressionTag' || node.type === 'RenderTag') {
			checkExprIdentifiers(node.expression, props, eachVars, issues);
			return;
		}
		for (const [k, item] of Object.entries(node)) {
			if (!SKIP_KEYS.has(k)) visit(item, eachVars);
		}
	};
	visit(fragment, new Set());
}

export function safeChildrenCall(render: Record<string, unknown>, allowTopbarActions = false) {
	const inner = render.expression as Record<string, unknown> | undefined;
	const call = inner?.type === 'ChainExpression' ? (inner.expression as Record<string, unknown>) : inner;
	const callee = call?.callee as Record<string, unknown> | undefined;
	const allowedName =
		callee?.type === 'Identifier' &&
		(callee.name === 'children' || (allowTopbarActions && callee.name === 'topbarActions'));
	return call?.type === 'CallExpression' &&
		call.optional === true &&
		allowedName &&
		Array.isArray(call.arguments) &&
		call.arguments.length === 0
		? { call, name: String(callee.name) }
		: undefined;
}

export function collectExprIdentifiers(node: unknown, out: Set<string>) {
	if (!node || typeof node !== 'object') return;
	if (Array.isArray(node)) {
		for (const item of node) collectExprIdentifiers(item, out);
		return;
	}
	const rec = node as Record<string, unknown>;
	if (rec.type === 'Identifier' && typeof rec.name === 'string') {
		out.add(rec.name);
		return;
	}
	if (rec.type === 'MemberExpression') {
		collectExprIdentifiers(rec.object, out);
		if (rec.computed) collectExprIdentifiers(rec.property, out);
		return;
	}
	if (rec.type === 'Property') {
		if (rec.computed) collectExprIdentifiers(rec.key, out);
		collectExprIdentifiers(rec.value, out);
		return;
	}
	for (const [k, v] of Object.entries(rec)) {
		if (!SKIP_KEYS.has(k)) collectExprIdentifiers(v, out);
	}
}

export function forwardedProps(node: Record<string, unknown>, out: Set<string>) {
	const attrs = (node.attributes as AST.Attribute[] | undefined) ?? [];
	for (const attr of attrs) {
		if (attr.type !== 'Attribute') continue;
		const ref = reference(attr);
		if (ref) {
			out.add(ref);
			continue;
		}
		if (attr.value && typeof attr.value === 'object') collectExprIdentifiers(attr.value, out);
	}
}

export function isForwardedCatalogProp(
	prop: string,
	forwarded: Set<string>,
	importedPaths: Set<string>,
	bindings: UiWiringPlan['bindings'],
	catalogPinnedProps?: ReadonlyMap<string, ReadonlySet<string>>,
	descendantPaths?: ReadonlySet<string>
) {
	if (!forwarded.has(prop)) return false;
	if (
		importedPaths.size > 0 &&
		bindings.some(
			(b) =>
				b.kind === 'field' &&
				b.prop === prop &&
				(importedPaths.has(canonicalComponentPath(b.component)) ||
					Boolean(descendantPaths?.has(canonicalComponentPath(b.component))))
		)
	) {
		return true;
	}
	if (!catalogPinnedProps) return false;
	for (const imported of importedPaths) {
		if (catalogPinnedProps.get(imported)?.has(prop)) return true;
	}
	return false;
}
