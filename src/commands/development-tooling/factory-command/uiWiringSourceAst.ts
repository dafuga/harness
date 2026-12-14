import type { AST } from 'svelte/compiler';

const SKIP_AST_KEYS = new Set(['loc', 'metadata', 'parent']);

export function literal(attr: AST.Attribute | undefined) {
	const val = attr?.value;
	if (!Array.isArray(val) || val.length !== 1 || val[0].type !== 'Text') return '';
	return val[0].data;
}

export function reference(attr: AST.Attribute) {
	if (Array.isArray(attr.value) && attr.value.length !== 1) return '';
	const val = Array.isArray(attr.value) ? attr.value[0] : attr.value;
	if (val === true || val.type !== 'ExpressionTag' || val.expression.type !== 'Identifier') return '';
	return val.expression.name;
}

export function walk(value: unknown, visit: (node: Record<string, unknown>) => void) {
	if (!value || typeof value !== 'object') return;
	if (Array.isArray(value)) {
		for (const item of value) walk(item, visit);
		return;
	}
	const node = value as Record<string, unknown>;
	visit(node);
	for (const [key, item] of Object.entries(node)) {
		if (!SKIP_AST_KEYS.has(key)) walk(item, visit);
	}
}

export function readsIdentifier(value: unknown, key: string): boolean {
	if (!value || typeof value !== 'object') return false;
	if (Array.isArray(value)) return value.some((item) => readsIdentifier(item, key));
	const node = value as Record<string, unknown>;
	if (node.type === 'Identifier' && node.name === key) return true;
	if (node.type === 'MemberExpression') {
		return readsIdentifier(node.object, key) || (node.computed === true && readsIdentifier(node.property, key));
	}
	for (const [k, item] of Object.entries(node)) {
		if (!SKIP_AST_KEYS.has(k) && readsIdentifier(item, key)) return true;
	}
	return false;
}

export function reads(node: AST.RegularElement, key: string) {
	let found = false;
	walk(node.fragment, (n) => {
		if (n.type === 'ExpressionTag' && readsIdentifier(n.expression, key)) found = true;
		if (n.type === 'EachBlock' && readsIdentifier(n.expression, key)) found = true;
		if (n.type === 'IfBlock' && readsIdentifier(n.test, key)) found = true;
	});
	return found;
}
