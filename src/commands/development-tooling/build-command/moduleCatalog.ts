// @harness-uid u_kw7hf3onif
import { basename } from 'node:path';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { UnitRegistryRepository } from '../../../repositories/verification-evidence/UnitRegistryRepository';
import { readAppSettings } from './buildAppSettings';
import type {
	PlannedModuleInput,
	PlannedModuleRow,
	RepoModule,
	RepoModuleCatalog
} from './moduleCatalog.types';
import { matchPlannedModule } from './plannedReuseMatch';
import type { PlannedModuleCandidate } from './plannedReuseMatch.types';

const ignoredFile = /(?:\.d\.ts|\.types\.ts|\.test\.ts|\.spec\.ts|Error\.ts|hooks\.server\.ts)$/;
const ignoredDir = /(?:^|\/)(?:auth|server-hooks|validators|configs)\//;
const fallbackRoots =
	/^(?:packages\/[^/]+\/src\/|src\/(?:services|stores|utils|lib|models|controllers|adapters|repositories)\/)/;

function isCandidateModulePath(path: string, under: (path: string) => boolean) {
	if (!path.endsWith('.ts') || ignoredFile.test(path) || ignoredDir.test(path)) return false;
	return under(path);
}

function defaultSummary(path: string) {
	return basename(path)
		.replace(/\.svelte\.ts$|\.ts$/, '')
		.replace(/([a-z0-9])([A-Z])/g, '$1 $2')
		.replace(/[-_+]+/g, ' ')
		.trim();
}

function keywords(pageName: string, visibleText: string) {
	const text = `${pageName.replace(/([a-z0-9])([A-Z])/g, '$1 $2')} ${visibleText}`;
	const tokens = text
		.toLowerCase()
		.split(/[^a-z0-9]+/)
		.filter((w) => w.length >= 3);
	return new Set(tokens);
}

function relevanceScore(item: RepoModule, terms: Set<string>, shared: string[]) {
	const hay = `${item.path} ${item.summary}`.toLowerCase();
	let score = 0;
	for (const term of terms) if (hay.includes(term)) score += 2;
	if (/(?:client|store|source|home|personal|sealed|api|catalog|live|session|mock)/.test(hay))
		score += 1;
	if (shared.some((folder) => item.path.startsWith(folder))) score += 2;
	return score;
}

async function readUnitSummaries(root: string, tree: CommitTreeAdapter) {
	const map = new Map<string, string>();
	const catalog = await new UnitRegistryRepository(root).read(tree).catch(() => undefined);
	if (!catalog) return map;
	for (const unit of catalog.manifests) {
		if (unit.status !== 'active' || !unit.responsibility) continue;
		for (const src of unit.owns.source) map.set(src, unit.responsibility.slice(0, 110));
	}
	return map;
}

/**
 * Discovers real non-visual TypeScript modules committed in the folders `harness.build.json` names
 * under `app.modules` (or fallback workspace/root module folders) and ranks the most relevant
 * entries for Step 1. A named folder outside the app's own package holds shared modules: it ranks
 * them higher.
 */
export async function discoverRepoModules(
	root: string,
	pageName: string,
	visibleText = ''
): Promise<RepoModuleCatalog> {
	const tree = await CommitTreeAdapter.open(root, 'HEAD').catch(() => undefined);
	if (!tree) return { entries: [], allPaths: new Set() };
	const files = (await tree.list()).map((e) => e.path);
	const app = readAppSettings(root);
	const named = (path: string) => app.modules.some((folder) => path.startsWith(folder));
	const preferred = files.filter((p) => isCandidateModulePath(p, named));
	const matched = preferred.length
		? preferred
		: files.filter((p) => isCandidateModulePath(p, (path) => fallbackRoots.test(path)));
	if (!matched.length) return { entries: [], allPaths: new Set() };
	const summaries = await readUnitSummaries(root, tree);
	const terms = keywords(pageName, visibleText);
	const own = app.package?.replace(/\/?$/, '/');
	const shared = app.modules.filter((folder) => !own || !folder.startsWith(own));
	const ranked = matched
		.map((path) => ({ path, summary: summaries.get(path) ?? defaultSummary(path) }))
		.sort(
			(a, b) =>
				relevanceScore(b, terms, shared) - relevanceScore(a, terms, shared) ||
				a.path.localeCompare(b.path)
		);
	return { entries: ranked.slice(0, 50), allPaths: new Set(matched) };
}

/** Settles Step 1 non-visual modules against committed repo paths and other pending/approved plans. */
export function settlePlannedModules(
	items: PlannedModuleInput[],
	catalog: RepoModuleCatalog,
	plannedModules: PlannedModuleCandidate[] = []
): PlannedModuleRow[] {
	if (!catalog.allPaths.size && !plannedModules.length) {
		return items.map((d) => ({
			name: d.name,
			description: d.description,
			usedBy: d.usedBy,
			...(d.repoPath ? { repoPath: d.repoPath } : {}),
			status: d.status ?? 'Implied by design'
		}));
	}
	return items.map((d) => {
		const rawPath = d.repoPath?.trim() ?? 'NEW';
		const existsInRepo = rawPath !== 'NEW' && catalog.allPaths.has(rawPath);
		if (existsInRepo) {
			const status = d.status === 'changes' ? 'changes' : 'exists';
			return {
				name: d.name,
				description: d.description,
				usedBy: d.usedBy,
				repoPath: rawPath,
				status
			};
		}
		const planned = matchPlannedModule(d, plannedModules);
		if (planned) {
			return {
				name: planned.name,
				description: d.description,
				usedBy: d.usedBy,
				repoPath: `PLANNED:${planned.owner}`,
				status: 'reuse-planned',
				plannedBy: planned.owner
			};
		}
		return {
			name: d.name,
			description: d.description,
			usedBy: d.usedBy,
			repoPath: 'NEW',
			status: 'new'
		};
	});
}
