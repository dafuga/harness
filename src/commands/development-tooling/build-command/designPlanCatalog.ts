// @harness-uid u_kw7hf3onif
import { toKebabCase } from '../../../helpers/strings/case';
import { tracePlanImports } from './designPlanImports';
import { basename } from 'node:path';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { buildInventory } from './buildInventory';
import { activeEntries } from './planBuild';
import type { ContractEntry } from '../contracts-command/contracts.types';

export async function designPlanCatalog(
	root: string,
	name: string,
	base: CommitTreeAdapter,
	boardTitle: string
) {
	const { tree, inventory } = await sourceCatalog(root, name, base);
	const entries = await activeEntries(root, tree);
	const target = inventory.target?.id ?? 'page.' + name.toLowerCase();
	const domain = name
		.replace(/^(Hub|App)/, '')
		.replace(/(?:Detail|Index|Overview)?(?:Page|Screen)$/, '')
		.toLowerCase()
		.replace(/s$/, '');
	const related = entries.filter(
		(e) => domain.length > 2 && basename(e.path).toLowerCase().includes(domain)
	);
	const closure = dependencyClosure(entries, target);
	const visible = entries.filter(
		(e) =>
			['component', 'page'].includes(e.kind) &&
			(!e.path.includes('/atoms/') || /(?:Button|Input|Select|Textarea)\.svelte$/i.test(e.path)) &&
			(closure.has(e.id) ||
				related.includes(e) ||
				/\/components\/(?:shared-primitives\/|[^/]+\/explorer-kit\/)/.test(e.path))
	);
	const imports = await tracePlanImports(
		tree,
		root,
		entries.find((e) => e.id === target),
		{
			domain,
			web: /\bweb\b/i.test(boardTitle),
			components: new Set(
				entries.filter((e) => closure.has(e.id) && e.kind === 'component').map((e) => e.path)
			)
		}
	);
	const data = entries.filter(
		(e) =>
			!['style', 'component', 'page', 'config', 'test'].includes(e.kind) &&
			(closure.has(e.id) || e.manifest.owns.source.some((path) => imports.has(path)))
	);
	return { tree, entries, target, visible, data, closure, imports };
}

function dependencyClosure(entries: ContractEntry[], target: string) {
	const byId = new Map(entries.map((e) => [e.id, e])),
		visited = new Set<string>(),
		queue = [target];
	for (const id of queue) {
		if (visited.has(id)) continue;
		visited.add(id);
		for (const e of byId.get(id)?.manifest.dependencies ?? []) queue.push(e.unit);
	}
	return visited;
}

async function sourceCatalog(root: string, name: string, base: CommitTreeAdapter) {
	let tree = base,
		inventory = await buildInventory('page', name, root, base.revision);
	if (!inventory.target && /^[\w-]+$/.test(name)) {
		const ref = await new GitAdapter(root).run([
			'log',
			'--branches',
			'--remotes',
			'--diff-filter=AM',
			'-1',
			'--format=%H',
			'--',
			':(glob)specification/units/*' + toKebabCase(name) + '.json'
		]);
		if (ref) {
			const git = new GitAdapter(root);
			const tips = await git.run([
				'for-each-ref',
				'--contains',
				ref,
				'--sort=-committerdate',
				'--format=%(objectname)',
				'refs/remotes'
			]);
			for (const revision of new Set([...tips.split('\n').filter(Boolean), ref])) {
				const candidate = await buildInventory('page', name, root, revision);
				if (candidate.target) {
					tree = await CommitTreeAdapter.open(root, revision);
					inventory = candidate;
					break;
				}
			}
		}
	}
	return { tree, inventory };
}
