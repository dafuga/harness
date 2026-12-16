// @harness-uid u_kw7hf3onif
import type { AST } from 'svelte/compiler';
import ts from 'typescript';
import { uiInstance } from './factoryUiProps';

function propNames(s: ts.Statement) {
	if (
		!ts.isVariableStatement(s) ||
		s.declarationList.declarations.length !== 1 ||
		s.modifiers?.length
	)
		throw Error();
	const d = s.declarationList.declarations[0];
	if (d.initializer?.getText() !== '$props()' || !ts.isObjectBindingPattern(d.name)) throw Error();
	return d.name.elements.map((item) => {
		if (!ts.isIdentifier(item.name) || item.propertyName || item.dotDotDotToken || item.initializer)
			throw Error();
		return item.name.text;
	});
}
function isLocalSpecifier(specifier: string) {
	return specifier.startsWith("'./") || specifier.startsWith('"./');
}
function namedImportsAreTypeOnly(s: ts.ImportDeclaration) {
	const list = s.importClause?.namedBindings;
	return (
		!!list &&
		ts.isNamedImports(list) &&
		list.elements.length > 0 &&
		list.elements.every((element) => element.isTypeOnly)
	);
}
function isTypeOnlyImport(s: ts.ImportDeclaration) {
	if (!isLocalSpecifier(s.moduleSpecifier.getText())) return false;
	const clause = s.importClause;
	if (!clause || clause.name) return false;
	if (clause.isTypeOnly) return true;
	return namedImportsAreTypeOnly(s);
}
function typeOnly(s: ts.Statement) {
	if (ts.isTypeAliasDeclaration(s) || ts.isInterfaceDeclaration(s)) return true;
	if (!ts.isImportDeclaration(s)) return false;
	return isTypeOnlyImport(s);
}
export function declared(source: string) {
	const file = uiInstance(source);
	const props = new Set<string>();
	for (const s of file?.statements ?? []) {
		if (typeOnly(s)) continue;
		for (const key of propNames(s)) {
			if (props.has(key)) throw Error();
			props.add(key);
		}
	}
	return props;
}
export function literal(attr: AST.Attribute | undefined) {
	const val = attr?.value;
	if (!Array.isArray(val) || val.length !== 1 || val[0].type !== 'Text') return '';
	return val[0].data;
}
export function reference(attr: AST.Attribute) {
	if (Array.isArray(attr.value) && attr.value.length !== 1) return '';
	const val = Array.isArray(attr.value) ? attr.value[0] : attr.value;
	if (val === true || val.type !== 'ExpressionTag' || val.expression.type !== 'Identifier')
		return '';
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
	for (const [key, item] of Object.entries(node))
		if (!['loc', 'metadata', 'parent'].includes(key)) walk(item, visit);
}
export function reads(node: AST.RegularElement, key: string) {
	let found = false;
	walk(node.fragment, (n) => {
		if (n.type === 'ExpressionTag' && (n.expression as { name?: string })?.name === key)
			found = true;
		if (n.type === 'EachBlock' && (n.expression as { name?: string })?.name === key) found = true;
	});
	return found;
}
