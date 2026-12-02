// @harness-uid u_kw7hf3onif
import { basename, dirname, join, normalize } from 'node:path';
import ts from 'typescript';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import type { ContractEntry } from '../contracts-command/contracts.types';

type Scope = { domain: string; web: boolean; components: Set<string> };

export async function tracePlanImports(
	tree: CommitTreeAdapter,
	root: string,
	target: ContractEntry | undefined,
	scope: Scope
) {
	const files = new Set(
		(await tree.list())
			.map((f) => f.path)
			.filter((p) => /(?:^|\/)src\//.test(p) && /\.(ts|svelte)$/.test(p) && !p.includes('/test/'))
	);
	const edges = new Map<string, Set<string>>();
	if (!target || !files.has(target.path)) return edges;
	const git = new GitAdapter(root);
	const load = (path: string) => readImports(tree, path, files);
	const hosts = await findHosts(git, tree.revision, target.path, { load, web: scope.web, files });
	const queue = [...hosts],
		seen = new Set<string>();
	for (const path of queue) {
		if (seen.has(path)) continue;
		seen.add(path);
		for (const child of await load(path)) {
			if (!includedChild(child, hosts, scope)) continue;
			const used = edges.get(child) ?? new Set<string>();
			used.add(path);
			edges.set(child, used);
			queue.push(child);
		}
	}
	return edges;
}

function resolveSource(path: string, alias: string, files: Set<string>) {
	const pkg = path.split('/src/')[0];
	let resolved: string | undefined;
	if (alias.startsWith('.')) resolved = join(dirname(path), alias);
	if (alias.startsWith('$reports/')) resolved = 'packages/reports/src/' + alias.slice(9);
	if (alias.startsWith('$lib/')) resolved = pkg + '/src/lib/' + alias.slice(5);
	if (alias.startsWith('$shared/')) resolved = 'packages/reports/src/components/' + alias.slice(8);
	if (!resolved) return undefined;
	const base = normalize(resolved);
	return [base, base + '.ts', base + '.svelte', base + '/index.ts'].find((p) => files.has(p));
}

async function readImports(tree: CommitTreeAdapter, path: string, files: Set<string>) {
	const text = await tree.read(path);
	const scripts = path.endsWith('.svelte')
		? [...text.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]).join('\n')
		: text;
	const imports = ts
		.preProcessFile(scripts, true, true)
		.importedFiles.map((f) => resolveSource(path, f.fileName, files))
		.filter((s): s is string => !!s);
	for (const [, api] of scripts.matchAll(/['"](\/api\/[a-z0-9/-]+)['"]/g)) {
		for (const f of files) if (f.endsWith('/routes' + api + '/+server.ts')) imports.push(f);
	}
	return [...new Set(imports)];
}

async function findHosts(
	git: GitAdapter,
	revision: string,
	target: string,
	{
		load,
		web,
		files
	}: { load: (path: string) => Promise<string[]>; web: boolean; files: Set<string> }
) {
	let level = [target];
	const hosts = new Set(level);
	for (let depth = 0; depth < 4 && level.length; depth++) {
		const next = new Set<string>();
		for (const child of level) {
			for (const line of await importingHosts(git, revision, child)) {
				const path = line.slice(line.indexOf(':') + 1);
				if (web && /^packages\/(?:desktop|mobile)\//.test(path)) continue;
				if (!hosts.has(path) && files.has(path) && (await load(path)).includes(child)) {
					next.add(path);
					hosts.add(path);
				}
			}
		}
		level = [...next];
	}
	return hosts;
}

function includedChild(child: string, hosts: Set<string>, scope: Scope) {
	if (hosts.has(child)) return true;
	if (child.endsWith('.svelte') && !scope.components.has(child)) return false;
	return scope.domain.length > 2 && child.toLowerCase().includes(scope.domain);
}

async function importingHosts(git: GitAdapter, revision: string, child: string) {
	const found = await git.attempt([
		'grep',
		'-l',
		'-F',
		basename(child),
		revision,
		'--',
		':(glob)**/src/**/*.svelte'
	]);
	return found?.split('\n') ?? [];
}
