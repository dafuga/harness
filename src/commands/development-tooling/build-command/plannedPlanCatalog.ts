// @harness-uid u_kw7hf3onif
import { readdir, readFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import type { OtherPlannedCatalog, PlannedSharedCandidate } from './plannedReuseMatch.types';

interface StoredSharedPart {
	name: string;
	description?: string;
	usedBy?: string[];
	decision?: string;
	designMatch?: string | null;
	library?: string;
	plannedBy?: string;
}

interface StoredModulePart {
	name: string;
	description?: string;
	repoPath?: string;
	status?: string;
	plannedBy?: string;
}

interface StoredPlanRun {
	result?: {
		name?: string;
		designRevision?: string;
		imageFolder?: string;
		shared?: StoredSharedPart[];
		data?: StoredModulePart[];
	};
	check?: { passed?: boolean };
}

interface StoredMark {
	part?: string;
	mark?: string;
	component?: string;
	owner?: string;
}

const normalizeTextName = (name: string) => name.replace(/[^a-z0-9]/gi, '').toLowerCase();
const nonEmpty = (value?: string | null) => (value?.trim() ? value.trim() : undefined);
const toPascal = (name: string) =>
	(name.match(/[A-Za-z0-9]+/g) ?? []).map((w) => w[0].toUpperCase() + w.slice(1)).join('');

function childPrimitivesOf(partName: string, allShared: StoredSharedPart[]): string[] {
	const target = partName.trim().toLowerCase();
	const out: string[] = [];
	for (const other of allShared) {
		if (other.name.trim().toLowerCase() === target) continue;
		const used = (other.usedBy ?? []).some((u) => u.trim().toLowerCase() === target);
		if (!used) continue;
		const label = nonEmpty(other.designMatch) ?? nonEmpty(other.library) ?? other.name;
		const key = normalizeTextName(label);
		if (key && !out.includes(key)) out.push(key);
	}
	return out;
}

function moduleOwner(item: StoredModulePart, page: string): string {
	if (item.plannedBy) return item.plannedBy;
	const match = /^PLANNED:(.+)$/.exec(item.repoPath?.trim() ?? '');
	return nonEmpty(match?.[1]) ?? page;
}

function isPlannedModule(mod: StoredModulePart): boolean {
	if (mod.status === 'new' || mod.status === 'reuse-planned') return true;
	return mod.repoPath === 'NEW' || Boolean(mod.repoPath?.startsWith('PLANNED:'));
}

function toSharedCandidate(
	part: StoredSharedPart,
	shared: StoredSharedPart[],
	meta: { page: string; folder: string; marks: Map<string, StoredMark> }
): PlannedSharedCandidate {
	const mark = meta.marks.get(part.name);
	const markOwner = mark?.mark === 'reuse-planned' ? mark.owner : undefined;
	const owner = part.plannedBy ?? markOwner ?? meta.page;
	const component = nonEmpty(part.designMatch) ?? nonEmpty(mark?.component) ?? toPascal(part.name);
	return {
		name: part.name,
		component,
		description: part.description ?? '',
		owner,
		children: childPrimitivesOf(part.name, shared),
		planFolder: meta.folder
	};
}

function collectShared(
	shared: StoredSharedPart[],
	meta: { page: string; folder: string; marks: Map<string, StoredMark> },
	out: PlannedSharedCandidate[]
) {
	for (const part of shared) {
		if (part.decision !== 'new' && part.decision !== 'reuse-planned') continue;
		out.push(toSharedCandidate(part, shared, meta));
	}
}

function collectFromPlan(
	plan: NonNullable<StoredPlanRun['result']>,
	folder: string,
	marks: Map<string, StoredMark>,
	out: OtherPlannedCatalog
) {
	const page = plan.name ?? '';
	if (!page) return;
	collectShared(plan.shared ?? [], { page, folder, marks }, out.shared);
	for (const mod of plan.data ?? []) {
		if (!isPlannedModule(mod)) continue;
		out.modules.push({
			name: mod.name,
			description: mod.description ?? '',
			owner: moduleOwner(mod, page),
			planFolder: folder
		});
	}
}

async function readJsonSafe<T>(path: string): Promise<T | undefined> {
	const text = await readFile(path, 'utf8').catch(() => undefined);
	if (!text) return undefined;
	try {
		return JSON.parse(text) as T;
	} catch {
		return undefined;
	}
}

async function readMarksMap(folderPath: string): Promise<Map<string, StoredMark>> {
	const raw = await readJsonSafe<{ marks?: StoredMark[] }>(
		join(folderPath, 'shared-components.json')
	);
	return new Map((raw?.marks ?? []).filter((m) => m.part).map((m) => [m.part!, m]));
}

async function readPassingRun(root: string, pageDir: string, entry: string) {
	const full = join(root, 'output/build-plans', pageDir, entry);
	const parsed = await readJsonSafe<StoredPlanRun>(join(full, 'run.json'));
	if (!parsed?.result?.name || parsed.check?.passed === false) return undefined;
	const mtime = (await stat(join(full, 'run.json')).catch(() => undefined))?.mtimeMs ?? 0;
	return { folder: join('output/build-plans', pageDir, entry), full, mtime, parsed };
}

async function latestDiskPlan(root: string, pageDir: string) {
	const pageName = decodeURIComponent(pageDir);
	const design = await readJsonSafe<{ revision?: string }>(
		join(root, 'designs/pages', `${pageName}.json`)
	);
	const entries = (
		await readdir(join(root, 'output/build-plans', pageDir)).catch(() => [] as string[])
	).filter((e) => e.startsWith('run-'));
	const runs = (
		await Promise.all(entries.map((entry) => readPassingRun(root, pageDir, entry)))
	).filter((r): r is NonNullable<typeof r> => Boolean(r));
	runs.sort((a, b) => b.mtime - a.mtime || b.folder.localeCompare(a.folder));
	const matching = design?.revision
		? runs.find((r) => r.parsed.result?.designRevision === design.revision)
		: undefined;
	return matching ?? runs[0];
}

async function readGitRefPlan(git: GitAdapter, oid: string) {
	const files = await git.attempt([
		'ls-tree',
		'-r',
		'--name-only',
		oid,
		'--',
		'output/build-plans'
	]);
	const runFile = (files ?? '').split('\n').find((f) => f.endsWith('/run.json'));
	if (!runFile) return undefined;
	const text = await git.attempt(['show', `${oid}:${runFile}`]);
	if (!text) return undefined;
	try {
		return { runFile, parsed: JSON.parse(text) as StoredPlanRun };
	} catch {
		return undefined;
	}
}

async function discoverGitRefPlans(root: string, seenPages: Set<string>, out: OtherPlannedCatalog) {
	const git = new GitAdapter(root);
	const refs = await git.attempt([
		'for-each-ref',
		'--format=%(objectname)',
		'refs/harness/build-plans'
	]);
	if (!refs) return;
	for (const oid of refs.split('\n').filter(Boolean)) {
		const hit = await readGitRefPlan(git, oid);
		const page = hit?.parsed.result?.name;
		if (!hit || !page || seenPages.has(page) || hit.parsed.check?.passed === false) continue;
		seenPages.add(page);
		collectFromPlan(hit.parsed.result!, hit.runFile.replace(/\/run\.json$/, ''), new Map(), out);
	}
}

function dedupeByOwner<T extends { owner: string; name: string }>(items: T[]): T[] {
	const seen = new Set<string>();
	return items.filter((item) => {
		const key = `${item.owner}:${normalizeTextName(item.name)}`;
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}

/**
 * Discovers parts and non-visual modules marked new (or reuse-planned) in OTHER pending or
 * approved plans on disk under `output/build-plans/` and in local `refs/harness/build-plans/*`.
 */
export async function discoverOtherPlans(
	root: string,
	currentPage: string
): Promise<OtherPlannedCatalog> {
	const out: OtherPlannedCatalog = { shared: [], modules: [] };
	const seenPages = new Set<string>([currentPage]);
	const dirs = await readdir(join(root, 'output/build-plans')).catch(() => [] as string[]);
	for (const dir of dirs.sort()) {
		const pageName = decodeURIComponent(dir);
		if (seenPages.has(pageName)) continue;
		const picked = await latestDiskPlan(root, dir);
		if (!picked?.parsed.result?.name) continue;
		seenPages.add(picked.parsed.result.name);
		const marks = await readMarksMap(picked.full);
		collectFromPlan(picked.parsed.result, picked.folder, marks, out);
	}
	await discoverGitRefPlans(root, seenPages, out);
	return { shared: dedupeByOwner(out.shared), modules: dedupeByOwner(out.modules) };
}
