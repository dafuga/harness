import { posix } from 'node:path';
import ts from 'typescript';
import type {
	HubImport,
	HubSources
} from '../../../audit/development-tooling/hubArchitecture.types';

export const APP_ENTRY =
	/^packages\/(hub|desktop)\/src\/(routes\/(.*\/)?\+[^/]+\.(ts|svelte)|hooks[^/]*\.ts|initializers\/initialize(Desktop|Preload)\.ts)$/;

/** The Cloudflare Workers' entry points, the `main` of each wrangler.jsonc. */
export const WORKER_ENTRY =
	/^packages\/(relay\/src\/index|tracker-hub\/src\/lib\/projects-sessions\/protocol\/productionWorker)\.ts$/;

/** @pure Script text of a source file; Svelte markup is left out. */
export function scriptText(path: string, contents: string): string {
	if (!path.endsWith('.svelte')) return contents;
	return [...contents.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)]
		.map((match) => match[1])
		.join('\n');
}

// One audit asks for the same file from several rules; parsing it once is enough.
const parsed = new Map<string, { contents: string; tree: ts.SourceFile }>();

/** @pure Parsed script of a source file. */
export function parseScript(path: string, contents: string): ts.SourceFile {
	const known = parsed.get(path);
	if (known?.contents === contents) return known.tree;
	const text = scriptText(path, contents);
	const tree = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
	parsed.set(path, { contents, tree });
	return tree;
}

/** @pure Static, re-export and dynamic imports, marked when only types cross. */
export function readImports(tree: ts.SourceFile): HubImport[] {
	const found: HubImport[] = [];
	const visit = (node: ts.Node) => {
		const next = importOf(node);
		if (next) found.push(next);
		ts.forEachChild(node, visit);
	};
	visit(tree);
	return found;
}

function importOf(node: ts.Node): HubImport | undefined {
	if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier))
		return { specifier: node.moduleSpecifier.text, typeOnly: typeOnlyImport(node) };
	if (ts.isExportDeclaration(node) && node.moduleSpecifier)
		return {
			specifier: (node.moduleSpecifier as ts.StringLiteral).text,
			typeOnly: node.isTypeOnly
		};
	if (ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword) {
		const [first] = node.arguments;
		if (first && ts.isStringLiteralLike(first)) return { specifier: first.text, typeOnly: false };
	}
	return undefined;
}

function typeOnlyImport(node: ts.ImportDeclaration): boolean {
	const clause = node.importClause;
	if (!clause) return false;
	if (clause.phaseModifier === ts.SyntaxKind.TypeKeyword) return true;
	const named = clause.namedBindings;
	if (clause.name || !named || !ts.isNamedImports(named)) return false;
	return named.elements.length > 0 && named.elements.every((element) => element.isTypeOnly);
}

function aliasBase(sources: HubSources, from: string, specifier: string): string | undefined {
	const segments = specifier.split('/');
	// A scoped package is named by its first two parts.
	const [head, ...rest] = specifier.startsWith('@')
		? [segments.slice(0, 2).join('/'), ...segments.slice(2)]
		: segments;
	const tail = rest.join('/');
	if (specifier.startsWith('.')) return posix.join(posix.dirname(from), specifier);
	if (head === '$reports') return posix.join('packages/reports/src', tail);
	if (head === '$desktop') return posix.join('packages/desktop/src', tail);
	if (head === '$shared') return posix.join('packages/reports/src/components', tail);
	if (head === '$lib') return posix.join(from.split('/').slice(0, 2).join('/'), 'src/lib', tail);
	const owner = sources.packages.get(head);
	const target = owner && exportTarget(owner.exports, tail ? `./${tail}` : '.');
	return owner && target ? posix.join(owner.folder, target) : undefined;
}

/** A package export by its exact key, else by a `./folder/*` pattern. */
function exportTarget(exports: Record<string, string>, key: string): string | undefined {
	if (exports[key]) return exports[key];
	for (const [pattern, target] of Object.entries(exports)) {
		const [start, end, more] = pattern.split('*');
		if (end === undefined || more !== undefined) continue;
		if (key.length < start!.length + end.length) continue;
		if (key.startsWith(start!) && key.endsWith(end))
			return target.replace('*', key.slice(start!.length, key.length - end.length));
	}
	return undefined;
}

/** @pure The repository file an import points at, when it is one of ours. */
export function resolveImport(
	sources: HubSources,
	from: string,
	specifier: string
): string | undefined {
	const base = aliasBase(sources, from, specifier.replace(/\?.*$/, ''));
	if (!base) return undefined;
	const source = base.replace(/\.js$/, '.ts');
	return [base, source, `${base}.ts`, `${base}.svelte.ts`, `${base}.js`, `${base}/index.ts`].find(
		(candidate) => sources.files.has(candidate)
	);
}

/** @pure Files loaded at run time from `entries`: the Hub web, Mac and iPhone apps by default. */
export function reachableFiles(sources: HubSources, entries = [APP_ENTRY]): Set<string> {
	const seen = new Set<string>();
	const queue = [...sources.files.keys()].filter((path) => entries.some((e) => e.test(path)));
	while (queue.length) {
		const path = queue.pop() as string;
		if (seen.has(path)) continue;
		seen.add(path);
		for (const next of readImports(parseScript(path, sources.files.get(path) ?? ''))) {
			const target = next.typeOnly ? undefined : resolveImport(sources, path, next.specifier);
			if (target && !seen.has(target)) queue.push(target);
		}
	}
	return seen;
}
