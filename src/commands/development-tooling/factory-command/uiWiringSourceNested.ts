import type { AST } from 'svelte/compiler';
import { readsIdentifier, walk } from './uiWiringSourceAst';
import type { EachAliasBinding } from './uiWiringSource.types';

const SKIP_AST_KEYS = new Set(['loc', 'metadata', 'parent']);

export function resolveBoundExprPath(
	value: unknown,
	expectedFields: ReadonlySet<string>,
	scope: ReadonlyMap<string, EachAliasBinding>
): EachAliasBinding | undefined {
	if (!value || typeof value !== 'object') return undefined;
	const node = value as Record<string, unknown>;
	if (node.type === 'ChainExpression') return resolveBoundExprPath(node.expression, expectedFields, scope);
	if (node.type === 'CallExpression') {
		const callee = node.callee as Record<string, unknown> | undefined;
		const cProp = callee?.property as Record<string, unknown> | undefined;
		if (callee?.type === 'MemberExpression' && callee.computed === false && cProp?.type === 'Identifier' && cProp.name === 'slice') {
			return resolveBoundExprPath(callee.object, expectedFields, scope);
		}
	}
	if (node.type === 'LogicalExpression') {
		return resolveBoundExprPath(node.left, expectedFields, scope) ?? resolveBoundExprPath(node.right, expectedFields, scope);
	}
	if (node.type === 'Identifier' && typeof node.name === 'string') {
		return scope.get(node.name) ?? (expectedFields.has(node.name) ? { root: node.name, path: [] } : undefined);
	}
	const prop = node.property as Record<string, unknown> | undefined;
	if (node.type === 'MemberExpression' && node.computed === false && prop?.type === 'Identifier') {
		const parent = resolveBoundExprPath(node.object, expectedFields, scope);
		if (parent) return { root: parent.root, path: [...parent.path, String(prop.name ?? '')] };
	}
	return undefined;
}

function patternPropKeyName(prop: Record<string, unknown>): string | undefined {
	const key = prop.key as Record<string, unknown> | undefined;
	if (key?.type === 'Identifier' && typeof key.name === 'string') return key.name;
	if (key?.type === 'Literal' && typeof key.value === 'string') return key.value;
	return undefined;
}

export function bindEachPattern(pattern: unknown, binding: EachAliasBinding, out: Map<string, EachAliasBinding>) {
	if (!pattern || typeof pattern !== 'object') return;
	const node = pattern as Record<string, unknown>;
	if (node.type === 'Identifier' && typeof node.name === 'string') {
		out.set(node.name, binding);
		return;
	}
	if (node.type === 'AssignmentPattern') {
		bindEachPattern(node.left, binding, out);
		return;
	}
	if (node.type === 'ObjectPattern' && Array.isArray(node.properties)) {
		for (const raw of node.properties) {
			if (!raw || typeof raw !== 'object') continue;
			const p = raw as Record<string, unknown>;
			if (p.type === 'RestElement') bindEachPattern(p.argument, binding, out);
			else {
				const keyName = patternPropKeyName(p);
				if (keyName) bindEachPattern(p.value, { root: binding.root, path: [...binding.path, keyName] }, out);
			}
		}
		return;
	}
	if (node.type === 'ArrayPattern' && Array.isArray(node.elements)) {
		for (const el of node.elements) {
			if (!el || typeof el !== 'object') continue;
			const item = el as Record<string, unknown>;
			bindEachPattern(item.type === 'RestElement' ? item.argument : item, binding, out);
		}
	}
}

export function collectEachAliases(
	fragment: AST.Fragment,
	expectedFields: ReadonlySet<string>,
	safeCalls?: Set<object>
): WeakMap<object, Map<string, EachAliasBinding>> {
	const elementAliases = new WeakMap<object, Map<string, EachAliasBinding>>();
	const visit = (value: unknown, scope: Map<string, EachAliasBinding>) => {
		if (!value || typeof value !== 'object') return;
		if (Array.isArray(value)) {
			for (const item of value) visit(item, scope);
			return;
		}
		const node = value as Record<string, unknown>;
		if ((node.type === 'RegularElement' || node.type === 'Component') && scope.size > 0) elementAliases.set(node, scope);
		if (node.type === 'EachBlock') {
			visit(node.expression, scope);
			const next = new Map(scope);
			const resolved = resolveBoundExprPath(node.expression, expectedFields, scope);
			if (resolved) {
				bindEachPattern(node.context, resolved, next);
				const expr = node.expression as Record<string, unknown> | undefined;
				const call = expr?.type === 'ChainExpression' ? (expr.expression as Record<string, unknown> | undefined) : expr;
				const callee = call?.callee as Record<string, unknown> | undefined;
				const cProp = callee?.property as Record<string, unknown> | undefined;
				if (safeCalls && call?.type === 'CallExpression' && callee?.type === 'MemberExpression' && callee.computed === false && cProp?.type === 'Identifier' && cProp.name === 'slice') {
					safeCalls.add(call);
				}
			}
			visit(node.body, next);
			visit(node.fallback, scope);
			return;
		}
		for (const [k, item] of Object.entries(node)) {
			if (!SKIP_AST_KEYS.has(k)) visit(item, scope);
		}
	};
	visit(fragment, new Map());
	return elementAliases;
}

function matchNestedMember(
	node: Record<string, unknown>,
	field: string,
	expectedFields: ReadonlySet<string>,
	aliases?: ReadonlyMap<string, EachAliasBinding>
): string | undefined {
	const prop = node.property as Record<string, unknown> | undefined;
	if (node.type !== 'MemberExpression' || node.computed !== false || prop?.type !== 'Identifier' || prop.name !== field) {
		return undefined;
	}
	for (const parent of expectedFields) {
		if (readsIdentifier(node.object, parent)) return parent;
	}
	const resolved = aliases ? resolveBoundExprPath(node.object, expectedFields, aliases) : undefined;
	return resolved && expectedFields.has(resolved.root) ? resolved.root : undefined;
}

export function readsNestedExpr(
	value: unknown,
	field: string,
	expectedFields: ReadonlySet<string>,
	aliases?: ReadonlyMap<string, EachAliasBinding>
): string | undefined {
	if (!value || typeof value !== 'object') return undefined;
	if (Array.isArray(value)) {
		for (const item of value) {
			const hit = readsNestedExpr(item, field, expectedFields, aliases);
			if (hit) return hit;
		}
		return undefined;
	}
	const node = value as Record<string, unknown>;
	const memberHit = matchNestedMember(node, field, expectedFields, aliases);
	if (memberHit) return memberHit;
	if (node.type === 'Identifier' && typeof node.name === 'string' && aliases) {
		const aliased = aliases.get(node.name);
		if (aliased && expectedFields.has(aliased.root) && aliased.path[aliased.path.length - 1] === field) {
			return aliased.root;
		}
	}
	for (const [k, item] of Object.entries(node)) {
		if (SKIP_AST_KEYS.has(k)) continue;
		const hit = readsNestedExpr(item, field, expectedFields, aliases);
		if (hit) return hit;
	}
	return undefined;
}

export function readsNestedField(
	node: AST.RegularElement,
	field: string,
	expectedFields: ReadonlySet<string>,
	aliases?: ReadonlyMap<string, EachAliasBinding>
): string | undefined {
	let targetField = field;
	let targetParents = expectedFields;
	if (field.includes('.')) {
		const parts = field.split('.').filter(Boolean);
		if (parts.length >= 2 && expectedFields.has(parts[0])) {
			targetField = parts[parts.length - 1];
			targetParents = new Set([parts[0]]);
		}
	}
	let found: string | undefined;
	walk(node.fragment, (n) => {
		if (found) return;
		if (n.type === 'ExpressionTag' || n.type === 'EachBlock') {
			found = readsNestedExpr(n.expression, targetField, targetParents, aliases);
		} else if (n.type === 'IfBlock') {
			found = readsNestedExpr(n.test, targetField, targetParents, aliases);
		}
	});
	if (found) return found;
	for (const attr of node.attributes) {
		if (attr.type !== 'Attribute' || !['value', 'checked', 'src', 'alt', 'title'].includes(attr.name)) continue;
		const hit = readsNestedExpr(attr.value, targetField, targetParents, aliases);
		if (hit) return hit;
	}
	return undefined;
}
