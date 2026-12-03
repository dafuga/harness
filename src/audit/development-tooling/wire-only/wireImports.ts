import { posix } from 'node:path';
import type { AST } from 'svelte/compiler';
import ts from 'typescript';
import type { WireTarget } from './auditWireOnly.types';

function importNames(specifier: string, node: ts.ImportDeclaration, names: Set<string>) {
	const clause = node.importClause;
	if (clause?.name && !clause.isTypeOnly) names.add(clause.name.text);
	if (!clause || (!clause.name && !clause.isTypeOnly)) return [specifier];
	return [];
}

/** Read static bindings for composition and reject alternate ways of loading a dependency. */
export function wireImports(target: WireTarget, script: AST.Script | undefined) {
	const names = new Set<string>();
	const rejected: string[] = [];
	if (!script) return { names, rejected };
	const origin = posix.dirname(target.target);
	const allowed = new Set(
		target.catalog.map((unit) => unit.import || relativeSpecifier(origin, unit.source))
	);
	const program = ts.createSourceFile(
		'wire.ts',
		target.source.slice(script.content.start, script.content.end),
		ts.ScriptTarget.Latest,
		true
	);
	function visit(node: ts.Node): void {
		if (ts.isImportDeclaration(node)) {
			const specifier = node.moduleSpecifier.getText(program).slice(1, -1);
			if (allowed.has(specifier)) rejected.push(...importNames(specifier, node, names));
			else rejected.push(specifier);
		}
		if (ts.isExportDeclaration(node) && node.moduleSpecifier)
			rejected.push(node.moduleSpecifier.getText(program));
		if (ts.isImportEqualsDeclaration(node)) rejected.push(node.getText(program));
		if (
			ts.isCallExpression(node) &&
			(node.expression.kind === ts.SyntaxKind.ImportKeyword ||
				node.expression.getText(program) === 'require' ||
				/^import\.meta\./.test(node.expression.getText(program)))
		)
			rejected.push(node.expression.getText(program));
		ts.forEachChild(node, visit);
	}
	visit(program);
	return { names, rejected };
}

function relativeSpecifier(from: string, source: string): string {
	const path = posix.relative(from, source);
	return path.startsWith('../') ? path : './' + path;
}

/** The markup walker skips expressions. Inspect expression loads in the template separately. */
export function templateLoads(node: unknown): string[] {
	const loads: string[] = [];
	function visit(value: unknown): void {
		if (!value || typeof value !== 'object') return;
		if (Array.isArray(value)) {
			value.forEach(visit);
			return;
		}
		const entry = value as Record<string, unknown>;
		if (entry.type === 'ImportExpression') loads.push('import()');
		if (entry.type === 'Identifier' && entry.name === 'require') loads.push('require');
		if (entry.type === 'MetaProperty') loads.push('import.meta');
		for (const [name, child] of Object.entries(entry)) {
			if (!['parent', 'metadata', 'loc'].includes(name)) visit(child);
		}
	}
	visit(node);
	return loads;
}
