// Read the local Svelte sources as data. Never import a component just to inspect it.
import { readdirSync, readFileSync, existsSync } from 'node:fs';
import { basename, dirname, relative, resolve } from 'node:path';
import ts from 'typescript';
import type { Candidate } from './contracts';
export { design, resolveLayout } from './layout';
export { componentCatalog, componentSnapshot, type ComponentChange } from './components';

function parse(path: string, source: string) {
	return ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
}
function declared(file: ts.SourceFile, name: string) {
	for (const node of file.statements) {
		if (ts.isInterfaceDeclaration(node) && node.name.text === name && !node.heritageClauses)
			return node.members;
		if (
			ts.isTypeAliasDeclaration(node) &&
			node.name.text === name &&
			ts.isTypeLiteralNode(node.type)
		)
			return node.type.members;
	}
}
function members(file: ts.SourceFile, type?: ts.TypeNode) {
	if (!type) return;
	if (ts.isTypeLiteralNode(type)) return type.members;
	if (!ts.isTypeReferenceNode(type)) return;
	const name = type.typeName.getText();
	return declared(file, name) ?? importedMembers(file, name);
}
function importedMembers(file: ts.SourceFile, name: string) {
	for (const node of file.statements) {
		if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier)) continue;
		const imports = node.importClause?.namedBindings;
		if (!imports || !ts.isNamedImports(imports)) continue;
		const entry = imports.elements.find((item) => item.name.text === name);
		const ref = node.moduleSpecifier.text;
		if (!entry || !ref.startsWith('./') || ref.includes('..')) continue;
		const path = resolve(dirname(file.fileName), ref + '.ts');
		if (existsSync(path))
			return declared(parse(path, readFileSync(path, 'utf8')), entry.propertyName?.text ?? name);
	}
}
function contract(file: ts.SourceFile) {
	for (const statement of file.statements) {
		if (!ts.isVariableStatement(statement)) continue;
		for (const dec of statement.declarationList.declarations) {
			const init = dec.initializer;
			if (!init || !ts.isCallExpression(init) || init.expression.getText() !== '$props') continue;
			const fields = members(file, dec.type ?? init.typeArguments?.[0]);
			if (!fields) return;
			return fieldContract(fields);
		}
	}
}
export function inventory(root: string, aliases: Record<string, string> = {}) {
	const users = new Map<string, Set<string>>();
	const items: Candidate[] = [];
	for (const source of readdirSync(root, { recursive: true, encoding: 'utf8' })
		.filter((s) => s.endsWith('.svelte'))
		.sort()) {
		const path = resolve(root, source);
		const text = readFileSync(path, 'utf8');
		const scripts = [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)];
		const file = parse(path, scripts.map((m) => m[1]).join('\n'));
		recordImports(file, root, path, aliases, users, source);
		const fields = contract(file);
		const tier = text.match(/@harness-tier (\w+)/)?.[1] ?? 'unclassified';
		items.push({
			source,
			name: basename(source, '.svelte'),
			tier,
			usedBy: [],
			...(fields ?? { props: [], unsupported: 'Needs contract review' })
		});
	}
	for (const item of items) item.usedBy = [...(users.get(item.source) ?? [])];
	return items;
}

function fieldContract(fields: readonly ts.TypeElement[]) {
	const props: string[] = [],
		slots: string[] = [],
		required: string[] = [];
	const types: Record<string, string> = Object.create(null);
	for (const field of fields) {
		if (!ts.isPropertySignature(field) || !ts.isIdentifier(field.name) || !field.type) return;
		const name = field.name.text;
		const type = field.type.getText();
		types[name] = type;
		if (/\bSnippet\b/.test(type)) {
			if (/Snippet\s*</.test(type)) return;
			slots.push(name);
		} else props.push(name);
		if (!field.questionToken) required.push(name);
	}
	return { props, slots, required, types };
}
function recordImports(
	file: ts.SourceFile,
	root: string,
	path: string,
	aliases: Record<string, string>,
	users: Map<string, Set<string>>,
	source: string
) {
	for (const node of file.statements) {
		if (
			!ts.isImportDeclaration(node) ||
			node.importClause?.isTypeOnly ||
			!ts.isStringLiteral(node.moduleSpecifier)
		)
			continue;
		const ref = node.moduleSpecifier.text;
		if (!ref.endsWith('.svelte')) continue;
		const alias = Object.keys(aliases).find((key) => ref.startsWith(key + '/'));
		if (!alias && !ref.startsWith('.')) continue;
		const full = alias
			? resolve(aliases[alias]!, ref.slice(alias.length + 1))
			: resolve(dirname(path), ref);
		const target = relative(root, full);
		if (!users.has(target)) users.set(target, new Set());
		users.get(target)!.add(source);
	}
}
