import type { VerificationScope } from '../verification-targets.types';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import ts from 'typescript';

type Declared = { names: string[]; literal: boolean };

/**
 * Compares each registered Vitest target with the test titles its file declares, without running
 * the file. A file that builds titles at run time (`each`, `skipIf`, variables) cannot be read
 * statically and is left to the runner's own exact-name check.
 */
export function scopeNameDrift(scopes: Record<string, VerificationScope>) {
	const gaps: string[] = [];
	let compared = 0;
	for (const [scenario, scope] of Object.entries(scopes)) {
		const root = scope.package === 'root' ? '..' : `../packages/${scope.package}`;
		for (const [target, tests] of Object.entries(scope.vitest)) {
			const file = resolve(import.meta.dirname, '..', root, target);
			if (!existsSync(file)) {
				gaps.push(`${scenario} ${target}: file is missing`);
				continue;
			}
			const declared = declaredTests(file);
			if (!declared.literal) continue;
			compared++;
			const registered = Object.keys(tests);
			for (const name of registered.filter((n) => !declared.names.includes(n)))
				gaps.push(`${scenario} ${target}: no test named "${name}"`);
			for (const name of declared.names.filter((n) => !registered.includes(n)))
				gaps.push(`${scenario} ${target}: unregistered test "${name}"`);
		}
	}
	return { gaps, compared };
}

function declaredTests(file: string): Declared {
	const found: Declared = { names: [], literal: true };
	declarations(file, found, new Set());
	if (!found.names.length) found.literal = false;
	return found;
}

/** A suite may declare tests in files it imports for effect, or in `*.cases` companions. */
function declarations(file: string, found: Declared, seen: Set<string>): void {
	seen.add(file);
	const code = readFileSync(file, 'utf8');
	const source = ts.createSourceFile(file, code, ts.ScriptTarget.Latest, true);
	collect(source, [], found);
	for (const node of source.statements) {
		if (!ts.isImportDeclaration(node) || !ts.isStringLiteralLike(node.moduleSpecifier)) continue;
		const specifier = node.moduleSpecifier.text;
		const declares = !node.importClause || specifier.endsWith('.cases');
		if (!specifier.startsWith('.') || !declares) continue;
		const cases = resolve(dirname(file), `${specifier}.ts`);
		if (existsSync(cases) && !seen.has(cases)) declarations(cases, found, seen);
	}
}

function collect(node: ts.Node, suites: string[], found: Declared): void {
	const call = ts.isCallExpression(node) ? testCall(node) : undefined;
	if (!call) {
		ts.forEachChild(node, (child) => collect(child, suites, found));
		return;
	}
	if (call.title === undefined) found.literal = false;
	else if (call.kind === 'describe')
		call.body.forEach((child) => collect(child, [...suites, call.title!], found));
	else found.names.push([...suites, call.title].join(' '));
}

function testCall(node: ts.CallExpression) {
	let callee: ts.Expression = node.expression;
	let modified = false;
	while (ts.isPropertyAccessExpression(callee) || ts.isCallExpression(callee)) {
		callee = callee.expression;
		modified = true;
	}
	if (!ts.isIdentifier(callee) || !['test', 'it', 'describe'].includes(callee.text))
		return undefined;
	const [title, ...body] = node.arguments;
	const literal = !modified && title && ts.isStringLiteralLike(title);
	return { kind: callee.text, title: literal ? title.text : undefined, body };
}
