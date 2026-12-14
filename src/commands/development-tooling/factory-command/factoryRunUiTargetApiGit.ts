import { execFileSync } from 'node:child_process';
import { basename, dirname } from 'node:path';
import ts from 'typescript';
import { z } from 'zod';
import { uiInstance } from './factoryUiProps';

const targetSchema = z.object({
	part: z.string().min(1),
	path: z
		.string()
		.max(512)
		.regex(/^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*(?:\.(?:svelte|types\.ts)|(?:\.[a-z0-9-]+)?\.css)$/i),
	target: z.string(),
	componentName: z.string(),
	planSha256: z.string().regex(/^[a-f0-9]{64}$/),
	content: z.string(),
	sharedDependencies: z.array(z.string())
});
const rowsSchema = z.array(targetSchema).min(1).max(100);

export const bundleFilesSchema = z.strictObject({
	files: z
		.array(z.strictObject({ path: z.string(), content: z.string().max(1024 * 1024) }))
		.min(1)
		.max(100)
});

export function invalidTargetApi(detail?: string): never {
	const suffix = detail ? ` (${detail})` : '';
	throw Object.assign(
		new Error(`Cannot verify the declared target API against the pinned plan.${suffix}`),
		{ code: 'INVALID_BUILD_REQUEST' }
	);
}

export function gitLocalRead(root: string, ...args: string[]): Buffer {
	return execFileSync(
		'git',
		['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs', ...args],
		{
			cwd: root,
			env: {
				PATH: process.env.PATH,
				GIT_NO_LAZY_FETCH: '1',
				GIT_ALLOW_PROTOCOL: '',
				GIT_CONFIG_NOSYSTEM: '1',
				GIT_CONFIG_GLOBAL: '/dev/null'
			},
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: 5000,
			maxBuffer: 1024 * 1024
		}
	);
}

export function isReplacedHubPageTarget(row: { path: string; content: string }): boolean {
	return (
		/^packages\/(?:reports|hub)\/src\/built\/(?:pages|components)\/Hub[A-Z]\w*\.svelte$/.test(row.path) &&
		row.content.includes('\nStates: ') &&
		row.content.includes(' -> ')
	);
}

export function parsePreparedTargets(prepared: unknown) {
	const list = rowsSchema.parse(prepared);
	const result = new Map<string, { componentName: string; replacedPage: boolean }>();
	const parts = new Set<string>();
	for (const row of list) {
		if (row.target !== row.path || basename(row.path, '.svelte') !== row.componentName) invalidTargetApi();
		if (row.planSha256 !== list[0].planSha256 || parts.has(row.part)) invalidTargetApi();
		parts.add(row.part);
		result.set(row.path, { componentName: row.componentName, replacedPage: isReplacedHubPageTarget(row) });
	}
	return result;
}

function lsTreeEntry(root: string, commit: string, path: string): string | undefined {
	const data = gitLocalRead(root, 'ls-tree', '-z', commit, '--', path).toString();
	if (!data) return undefined;
	const tab = data.indexOf('\t');
	if (data.slice(tab + 1) !== path + '\0') invalidTargetApi();
	return data.slice(0, tab);
}

export function blobAt(root: string, commit: string, path: string): string | undefined {
	const found = lsTreeEntry(root, commit, path);
	if (found) {
		const blob = /^100(?:644|755) blob ([a-f0-9]+)$/.exec(found)?.[1];
		return blob ?? invalidTargetApi();
	}
	for (let parent = dirname(path); parent !== '.'; parent = dirname(parent)) {
		const ancestor = lsTreeEntry(root, commit, parent);
		if (ancestor && !ancestor.startsWith('040000 tree ')) invalidTargetApi();
		if (ancestor) break;
	}
	return undefined;
}

export function blobSource(root: string, commit: string, path: string): ts.SourceFile | undefined {
	const id = blobAt(root, commit, path);
	if (!id) return undefined;
	const data = gitLocalRead(root, 'cat-file', 'blob', id);
	const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
	const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	if ((file as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics.length) {
		invalidTargetApi();
	}
	return file;
}

const typePathRe = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z][\w.-]*\.ts$/;
function candidateName(joined: string, specifier: string): string {
	if (specifier.endsWith('.ts')) return joined;
	if (/\.(?:m?js)$/.test(specifier)) return joined.replace(/\.(?:m?js)$/, '.ts');
	return joined + '.ts';
}

export function siblingPath(specifier: string, fromPath: string): string | undefined {
	const parts = fromPath.split('/').slice(0, -1);
	for (const segment of specifier.split('/')) {
		if (segment === '.' || segment === '') continue;
		if (segment === '..') {
			if (!parts.length) invalidTargetApi();
			parts.pop();
		} else parts.push(segment);
	}
	const candidate = candidateName(parts.join('/'), specifier);
	return typePathRe.test(candidate) ? candidate : undefined;
}

/** Only relative sibling type modules under src read through the pinned blob reader. */
export function typeResolver(root: string, commit: string) {
	const cache = new Map<string, ts.SourceFile | undefined>();
	return (specifier: string, fromPath: string) => {
		if (!specifier.startsWith('./') && !specifier.startsWith('../')) return undefined;
		const key = fromPath + '\0' + specifier;
		if (cache.has(key)) return cache.get(key);
		const path = siblingPath(specifier, fromPath);
		const found = path ? blobSource(root, commit, path) : undefined;
		cache.set(key, found);
		return found;
	};
}

export function extractPinnedHeader(source: string): string | undefined {
	const file = uiInstance(source);
	if (!file) return undefined;
	const lines: string[] = [];
	for (const stmt of file.statements) {
		if (ts.isImportDeclaration(stmt) && stmt.importClause?.isTypeOnly) {
			lines.push(stmt.getText(file).replace(/\s+/g, ' ').trim());
		} else if (
			ts.isVariableStatement(stmt) &&
			stmt.declarationList.declarations.some((d) => d.initializer?.getText(file) === '$props()')
		) {
			lines.push(stmt.getText(file).replace(/\s+/g, ' ').trim());
		}
	}
	const joined = lines.join(' ');
	return joined && joined.length <= 1200 ? joined : undefined;
}

export function extractDestructuredProps(source: string) {
	const file = uiInstance(source);
	if (!file) return undefined;
	for (const stmt of file.statements) {
		if (!ts.isVariableStatement(stmt)) continue;
		for (const d of stmt.declarationList.declarations) {
			if (d.initializer?.getText(file) !== '$props()' || !ts.isObjectBindingPattern(d.name)) continue;
			const out: Array<{ name: string; type: string; optional: boolean }> = [];
			for (const el of d.name.elements) {
				if (el.dotDotDotToken || !ts.isIdentifier(el.name)) return undefined;
				out.push({ name: el.name.text, type: 'unknown', optional: Boolean(el.initializer) });
			}
			return out;
		}
	}
	return undefined;
}
