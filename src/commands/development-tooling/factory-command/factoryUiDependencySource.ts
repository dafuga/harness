// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import { parse } from 'svelte/compiler';
import ts from 'typescript';

function reject(): never {
	throw Object.assign(new Error('Unverified committed UI component dependency'), {
		code: 'INVALID_BUILD_REQUEST'
	});
}

function property(value: ts.Expression, key: string): ts.Expression {
	if (!ts.isObjectLiteralExpression(value)) reject();
	const matches: ts.Expression[] = [];
	for (const field of value.properties) {
		if (
			!ts.isPropertyAssignment(field) ||
			!(ts.isIdentifier(field.name) || ts.isStringLiteral(field.name))
		)
			reject();
		if (field.name.text === key) matches.push(field.initializer);
	}
	return matches.length === 1 ? matches[0] : reject();
}

// Read literal kit.alias configuration without loading the app or evaluating its config.
function aliasRoot(config: string, name: string) {
	const file = ts.createSourceFile(
		'svelte.config.js',
		config,
		ts.ScriptTarget.Latest,
		true,
		ts.ScriptKind.JS
	);
	const exports = file.statements.filter(ts.isExportAssignment);
	if (exports.length !== 1 || exports[0].isExportEquals) reject();
	const kit = property(exports[0].expression, 'kit');
	const value = property(property(kit, 'alias'), name);
	if (!ts.isStringLiteral(value) || !/^\.\.\/[\w-]+\/src$/.test(value.text)) reject();
	return 'packages/' + value.text.slice(3);
}

function resolved(from: string, specifier: string, alias: (name: string) => string) {
	const owner = /^(?:packages\/[\w-]+\/)?src\//.exec(from)?.[0];
	if (!owner) reject();
	const named = /^(\$[\w-]+)\/((?:[\w-]+\/)*[A-Z]\w*\.svelte)$/.exec(specifier);
	if (named) return alias(named[1]) + '/' + named[2];
	if (!/^(?:\.\/|(?:\.\.\/)+)(?:[\w-]+\/)*[A-Z]\w*\.svelte$/.test(specifier)) reject();
	const path = posix.join(posix.dirname(from), specifier);
	// Do not allow climbing out and re-entering the same tree.
	const depth = posix.dirname(from).slice(owner.length).split('/').filter(Boolean).length;
	if ((specifier.match(/\.\.\//g)?.length ?? 0) > depth || !path.startsWith(owner)) reject();
	return path;
}

function rendered(node: unknown, names: Set<string>) {
	if (!node || typeof node !== 'object') return;
	const value = node as Record<string, unknown>;
	if (value.type === 'Component' && typeof value.name === 'string') names.add(value.name);
	for (const child of Object.values(value)) rendered(child, names);
}

function typeOnly(statement: object) {
	return 'importKind' in statement && statement.importKind === 'type';
}

function mounts(source: string) {
	const ast = parse(source, { modern: true });
	const tags = new Set<string>();
	rendered(ast.fragment, tags);
	const components = new Map<string, string>();
	const statements = ast.instance?.content.body ?? [];
	for (const statement of statements.filter((s) => !typeOnly(s))) {
		if (statement.type !== 'ImportDeclaration') continue;
		for (const field of statement.specifiers) {
			if (field.type !== 'ImportDefaultSpecifier' || !tags.has(field.local.name)) continue;
			if (components.has(field.local.name)) reject();
			if (typeof statement.source.value !== 'string') reject();
			components.set(field.local.name, statement.source.value);
		}
	}
	return components;
}

/** Only traverse the named, committed components from the declared route through its entry. */
export function verifyUiMounts(
	scope: { appRoot: string; routePath: string; entryPath: string },
	targets: Map<string, string>,
	read: (file: string) => string
) {
	try {
		const { appRoot, routePath, entryPath } = scope;
		const entry = verifiedEntry(routePath, entryPath, targets, read);
		const config = posix.dirname(appRoot) + '/svelte.config.js';
		const alias = (key: string) => aliasRoot(read(config), key);
		const seen = new Set([entry]);
		for (const name of seen) {
			const path = targets.get(name) ?? reject();
			for (const [child, ref] of mounts(read(path))) {
				if (!targets.has(child)) continue;
				if (resolved(path, ref, alias) !== targets.get(child)) reject();
				seen.add(child);
			}
		}
		if (seen.size !== targets.size) reject();
	} catch {
		reject();
	}
}

function verifiedEntry(
	routePath: string,
	entryPath: string,
	targets: Map<string, string>,
	read: (path: string) => string
) {
	const entry = posix.basename(entryPath, '.svelte');
	const source = mounts(read(routePath)).get(entry);
	if (
		!source ||
		targets.get(entry) !== entryPath ||
		resolved(routePath, source, reject) !== entryPath
	)
		reject();
	return entry;
}
