// @harness-uid u_kw7hf3onif
import { basename, dirname, join, normalize } from 'node:path';
import ts from 'typescript';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import type { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import type { ContractEntry } from '../contracts-command/contracts.types';

export async function tracePlanImports(
	tree: CommitTreeAdapter,
	root: string,
	target: ContractEntry | undefined,
	domain: string
) {
	const files = new Set(
		(await tree.list())
			.map((f) => f.path)
			.filter((p) => /(?:^|\/)src\//.test(p) && /\.(ts|svelte)$/.test(p) && !p.includes('/test/'))
	);
	const edges = new Map<string, Set<string>>();
	if (!target || !files.has(target.path)) return edges;
	const git = new GitAdapter(root);
	const load = async (path: string) => {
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
	};
	let level = [target.path];
	const hosts = new Set(level);
	for (let depth = 0; depth < 4 && level.length; depth++) {
		const next = new Set<string>();
		for (const child of level) {
			const found = await git.attempt([
				'grep',
				'-l',
				'-F',
				basename(child),
				tree.revision,
				'--',
				':(glob)**/src/**/*.svelte'
			]);
			for (const line of found?.split('\n') ?? []) {
				const path = line.slice(line.indexOf(':') + 1);
				if (!hosts.has(path) && files.has(path) && (await load(path)).includes(child)) {
					next.add(path);
					hosts.add(path);
				}
			}
		}
		level = [...next];
	}
	const queue = [...hosts],
		seen = new Set<string>();
	for (const path of queue) {
		if (seen.has(path)) continue;
		seen.add(path);
		for (const child of await load(path)) {
			const relevant = domain.length > 2 && child.toLowerCase().includes(domain);
			if (!relevant && !hosts.has(child)) continue;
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
	const resolved = alias.startsWith('.')
		? join(dirname(path), alias)
		: alias.startsWith('$reports/')
			? 'packages/reports/src/' + alias.slice(9)
			: alias.startsWith('$lib/')
				? pkg + '/src/lib/' + alias.slice(5)
				: alias.startsWith('$shared/')
					? 'packages/reports/src/components/' + alias.slice(8)
					: undefined;
	if (!resolved) return undefined;
	const base = normalize(resolved);
	return [base, base + '.ts', base + '.svelte', base + '/index.ts'].find((p) => files.has(p));
}
