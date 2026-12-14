import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { compile } from 'svelte/compiler';
import ts from 'typescript';

const COMMIT_RE = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const SAFE_REPO_PATH = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[\w.-]+$/;
const COMMAND_SHARED_HELPERS = new Set([
	'packages/reports/src/helpers/strings/humanize.ts',
	'packages/reports/src/helpers/strings/formatTime.ts'
]);
const IMPORT_RE =
	/\b(?:import|export)\b[^'"]*?\bfrom\s*['"]([^'"]+)['"]|\bimport\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]/g;
const MAX_REUSED_MODULES = 64;

function readGitBlob(root: string, commit: string, path: string): string | undefined {
	if (!SAFE_REPO_PATH.test(path) || path.split('/').includes('..')) return undefined;
	try {
		return execFileSync(
			'git',
			['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs', 'show', `${commit}:${path}`],
			{
				cwd: root,
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'pipe'],
				timeout: 5000,
				maxBuffer: 1024 * 1024,
				env: {
					PATH: process.env.PATH,
					GIT_NO_LAZY_FETCH: '1',
					GIT_ALLOW_PROTOCOL: '',
					GIT_CONFIG_NOSYSTEM: '1',
					GIT_CONFIG_GLOBAL: '/dev/null'
				}
			}
		);
	} catch {
		return undefined;
	}
}

function resolveImportPath(fromPath: string, spec: string): string | undefined {
	if (spec.startsWith('/packages/') || spec.startsWith('/src/')) return spec.slice(1);
	if (spec.startsWith('$reports/')) return 'packages/reports/src/' + spec.slice('$reports/'.length);
	if (spec.startsWith('$shared/')) return 'packages/reports/src/components/' + spec.slice('$shared/'.length);
	if (spec.startsWith('$desktop/')) return 'packages/desktop/src/' + spec.slice('$desktop/'.length);
	if (spec.startsWith('$hub/')) return 'packages/hub/src/' + spec.slice('$hub/'.length);
	if (!spec.startsWith('./') && !spec.startsWith('../')) return undefined;
	const dir = posix.dirname(fromPath.replace(/^\/+/, ''));
	return posix.normalize(posix.join(dir, spec));
}

function extractImports(code: string): string[] {
	const found: string[] = [];
	for (const match of code.matchAll(IMPORT_RE)) {
		const spec = match[1] ?? match[2] ?? match[3];
		if (spec) found.push(spec);
	}
	return found;
}

function rewriteAliasImports(code: string): string {
	return code
		.replace(
			/(\b(?:import|export)\b[^'"]*?\bfrom\s*|\bimport\s*\(\s*|\bimport\s*)(['"])(\$(?:reports|shared|desktop|hub)\/)([^'"]+)\2/g,
			(_m, prefix: string, quote: string, alias: string, rest: string) => {
				const base =
					alias === '$reports/'
						? '/packages/reports/src/'
						: alias === '$shared/'
							? '/packages/reports/src/components/'
							: alias === '$desktop/'
								? '/packages/desktop/src/'
								: '/packages/hub/src/';
				return `${prefix}${quote}${base}${rest}${quote}`;
			}
		)
		.replace(
			/(\bimport\b[^'"]*?\bfrom\s*['"][^'"]+\.json['"])\s+(?:with|assert)\s*\{\s*type\s*:\s*['"]json['"]\s*,?\s*\}/g,
			'$1'
		)
		.replace(
			/(\bimport\s*\(\s*['"][^'"]+\.json['"])\s*,\s*\{\s*(?:with|assert)\s*:\s*\{\s*type\s*:\s*['"]json['"]\s*,?\s*\}\s*,?\s*\}\s*\)/g,
			'$1)'
		);
}

function lowerAtomicTags(source: string): string {
	if (!/@harness-atoms\b/.test(source)) return source;
	return source.replace(/<(\/?)hx-([a-z][a-z0-9]*)(?=[\s/>])/gi, '<$1$2');
}

function compileReusedBlob(path: string, source: string): string | undefined {
	if (path.endsWith('.json')) {
		return `export default ${JSON.stringify(JSON.parse(source))};\n`;
	}
	if (path.endsWith('.svelte')) {
		return rewriteAliasImports(
			compile(lowerAtomicTags(source), { filename: path, modernAst: true, css: 'injected' }).js.code
		);
	}
	if (path.endsWith('.css')) {
		return `const s = document.createElement('style'); s.textContent = ${JSON.stringify(source)}; document.head.append(s); export {};`;
	}
	if (path.endsWith('.ts') || path.endsWith('.js') || path.endsWith('.mjs')) {
		return rewriteAliasImports(
			ts.transpileModule(source, {
				compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ESNext }
			}).outputText
		);
	}
	return undefined;
}

function resolveBlobForSpec(root: string, commit: string, resolved: string) {
	const candidates = /\.[a-z]+$/i.test(resolved)
		? [resolved]
		: [resolved + '.ts', resolved + '.js', resolved + '/index.ts', resolved + '/index.js'];
	for (const candidate of candidates) {
		if (COMMAND_SHARED_HELPERS.has(candidate)) {
			const diskPath = join(root, candidate);
			if (existsSync(diskPath)) return { path: candidate, source: readFileSync(diskPath, 'utf8') };
		}
		const source = readGitBlob(root, commit, candidate);
		if (source !== undefined) return { path: candidate, source };
	}
	return undefined;
}

/**
 * Compile read-only catalog components and local helpers imported by generated
 * candidate modules from the pinned planCommit so the offline browser resolves them.
 */
export function addReusedPlanModules(
	root: string,
	planCommit: unknown,
	modules: Map<string, string>
): void {
	if (typeof planCommit !== 'string' || !COMMIT_RE.test(planCommit)) return;
	for (const [k, code] of [...modules.entries()]) {
		const rewritten = rewriteAliasImports(code);
		if (rewritten !== code) modules.set(k, rewritten);
	}
	const queue: Array<{ path: string; code: string }> = [...modules.entries()].map(([k, code]) => ({
		path: k.replace(/^\/+/, ''),
		code
	}));
	let added = 0;
	while (queue.length > 0 && added < MAX_REUSED_MODULES) {
		const current = queue.shift()!;
		for (const spec of extractImports(current.code)) {
			const resolved = resolveImportPath(current.path, spec);
			if (!resolved) continue;
			const key = '/' + resolved;
			if (modules.has(key)) continue;
			const found = resolveBlobForSpec(root, planCommit, resolved);
			if (!found) continue;
			const compiled = compileReusedBlob(found.path, found.source);
			if (compiled === undefined) continue;
			modules.set(key, compiled);
			if (found.path !== resolved) modules.set('/' + found.path, compiled);
			queue.push({ path: found.path, code: compiled });
			added++;
			if (added >= MAX_REUSED_MODULES) break;
		}
	}
}
