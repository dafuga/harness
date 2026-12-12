import { posix } from 'node:path';
import ts from 'typescript';

function invalid(): never {
	throw new Error('Invalid type-only import');
}

// The worktree, package manager, tsconfig and application config are never consulted.
function sourceRoot(component: string) {
	const root = /^(?:packages\/[\w-]+\/)?src\//.exec(component)?.[0];
	return root ?? invalid();
}

function location(component: string, from: string) {
	const root = sourceRoot(component);
	if (from.startsWith('./') || from.startsWith('../')) {
		const file = posix.join(posix.dirname(component), from);
		if (
			!file.startsWith(root) ||
			posix.relative(posix.dirname(component), file) !== from.replace(/^\.\//, '')
		)
			invalid();
		return file;
	}
	const aliases = new Map([
		['$lib', root + 'lib'],
		['$reports', 'packages/reports/src'],
		['$shared', 'packages/reports/src/components'],
		['$desktop', 'packages/desktop/src']
	]);
	const [key, ...parts] = from.split('/');
	const base = aliases.get(key);
	if (base) {
		if (parts.includes('..') || parts.includes('.')) invalid();
		return [base, ...parts].join('/');
	}
	if (from.startsWith('/') || from.startsWith('.')) invalid();
	return undefined;
}

function declarationPath(component: string, from: string) {
	if (!/(?:^|[/.])types(?:\.ts)?$|\.d\.ts$/.test(from)) return undefined;
	if (from.length > 512 || !/^\$?[\w./-]+$/.test(from)) invalid();
	const file = location(component, from);
	if (!file) return undefined;
	if (!/^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[\w-][\w.-]*$/.test(file)) invalid();
	return file.endsWith('.ts') ? file : file + '.ts';
}

function identifier(node: ts.Node) {
	if (!ts.isIdentifier(node) || !/^[a-zA-Z_$][\w$]{0,79}$/.test(node.text)) invalid();
	return node.text;
}

function bindings(statement: ts.ImportDeclaration, used: Set<string>) {
	const clause = statement.importClause;
	const list = clause?.namedBindings;
	if (!clause || !list || !ts.isNamedImports(list)) return [];
	return list.elements.filter((e) => (clause.isTypeOnly || e.isTypeOnly) && used.has(e.name.text));
}

function specifier(statement: ts.ImportDeclaration) {
	const module = statement.moduleSpecifier;
	if (!ts.isStringLiteral(module) || module.getText().slice(1, -1) !== module.text) invalid();
	return module.text;
}

export function typeBindings(component: string, file: ts.SourceFile, used: Set<string>) {
	const found = new Map<string, { name: string; from: string; imported?: string; path?: string }>();
	for (const statement of file.statements) {
		if (!ts.isImportDeclaration(statement)) continue;
		for (const binding of bindings(statement, used)) {
			const name = identifier(binding.name);
			const imported = identifier(binding.propertyName ?? binding.name);
			const from = specifier(statement);
			const path = declarationPath(component, from);
			if (!path && !(from === 'svelte' && imported === 'Snippet')) continue;
			if (found.has(name)) invalid();
			const alias = binding.propertyName ? { imported } : {};
			found.set(name, { name, from, ...alias, path });
		}
	}
	return found;
}
