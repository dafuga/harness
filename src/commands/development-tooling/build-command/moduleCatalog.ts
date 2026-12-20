// @harness-uid u_kw7hf3onif
import { basename } from 'node:path';
import { CommitTreeAdapter } from '../../../adapters/git-source-history/CommitTreeAdapter';
import { UnitRegistryRepository } from '../../../repositories/verification-evidence/UnitRegistryRepository';
import type {
	PlannedModuleInput,
	PlannedModuleRow,
	RepoModule,
	RepoModuleCatalog
} from './moduleCatalog.types';

const ignoredFile = /(?:\.d\.ts|\.types\.ts|\.test\.ts|\.spec\.ts|Error\.ts|hooks\.server\.ts)$/;
const ignoredDir = /(?:^|\/)(?:auth|server-hooks|validators|configs)\//;
const preferredRoots = /^(?:packages\/(?:hub|shared)\/src\/)/;
const fallbackRoots =
	/^(?:packages\/[^/]+\/src\/|src\/(?:services|stores|utils|lib|models|controllers|adapters|repositories)\/)/;

function isCandidateModulePath(path: string, pattern: RegExp) {
	if (!path.endsWith('.ts') || ignoredFile.test(path) || ignoredDir.test(path)) return false;
	return pattern.test(path);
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

function relevanceScore(item: RepoModule, terms: Set<string>) {
	const hay = `${item.path} ${item.summary}`.toLowerCase();
	let score = 0;
	for (const term of terms) if (hay.includes(term)) score += 2;
	if (/(?:client|store|source|home|personal|sealed|api|catalog|live|session|mock)/.test(hay))
		score += 1;
	if (item.path.startsWith('packages/shared/src/')) score += 2;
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
 * Discovers real non-visual TypeScript modules committed in packages/hub/src and packages/shared/src
 * (or fallback workspace/root module folders) and ranks the most relevant entries for Step 1.
 */
export async function discoverRepoModules(
	root: string,
	pageName: string,
	visibleText = ''
): Promise<RepoModuleCatalog> {
	const tree = await CommitTreeAdapter.open(root, 'HEAD').catch(() => undefined);
	if (!tree) return { entries: [], allPaths: new Set() };
	const files = (await tree.list()).map((e) => e.path);
	const preferred = files.filter((p) => isCandidateModulePath(p, preferredRoots));
	const matched = preferred.length
		? preferred
		: files.filter((p) => isCandidateModulePath(p, fallbackRoots));
	if (!matched.length) return { entries: [], allPaths: new Set() };
	const summaries = await readUnitSummaries(root, tree);
	const terms = keywords(pageName, visibleText);
	const ranked = matched
		.map((path) => ({ path, summary: summaries.get(path) ?? defaultSummary(path) }))
		.sort(
			(a, b) => relevanceScore(b, terms) - relevanceScore(a, terms) || a.path.localeCompare(b.path)
		);
	return { entries: ranked.slice(0, 50), allPaths: new Set(matched) };
}

/** Settles Step 1 non-visual modules against real committed repo paths. */
export function settlePlannedModules(
	items: PlannedModuleInput[],
	catalog: RepoModuleCatalog
): PlannedModuleRow[] {
	if (!catalog.allPaths.size) {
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
		const repoPath = existsInRepo ? rawPath : 'NEW';
		const existingStatus = d.status === 'changes' ? 'changes' : 'exists';
		const status = existsInRepo ? existingStatus : 'new';
		return { name: d.name, description: d.description, usedBy: d.usedBy, repoPath, status };
	});
}
