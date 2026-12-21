import type { LiveProjectPartsSnapshot } from './readLiveProjectParts.types';
import type { ExploreGitSnapshot } from './explorerGitSnapshot';
import { findGitRoot, isMainRef, resolveInternalRef, resolveMainRef, tryGit } from './explorerGit';
import type { ExplorerReadResult } from './readPartHistory.types';
import { resolveDesignMatchMap } from './readDesignMatchStore';
import { readTestRuns } from '../factories/TestFactory.readRuns';
import type {
	PartBuildInfo,
	PartBuildRecord,
	PartBuildState,
	PartBuiltChildRef,
	PartBuiltEntry,
	PartComparisonRecord,
	PartDesignMatchSummary,
	ProjectBuiltResponse,
	ReadBuiltStatusOptions
} from './readPartBuilt.types';

export type { ReadBuiltStatusOptions };

const SAFE_PROJECT_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/;
const BUILT_STATUSES = new Set(['Live', 'Complete', 'Built', 'Source']);
const MATCH_THRESHOLD = 90;

const isBuiltState = (s: PartBuildState) => s === 'built-matching' || s === 'built-differs';

function pickComparison(list: readonly PartComparisonRecord[] | undefined, part: string) {
	const matches = list?.filter((r) => r.part === part && Number.isFinite(r.matchPercent)) ?? [];
	if (!matches.length) return null;
	return [...matches].sort(
		(a, b) => Date.parse(b.comparedAt ?? '') - Date.parse(a.comparedAt ?? '')
	)[0];
}

function normalizeBuildInfo(
	picked: PartBuildRecord,
	fallback: PartBuildInfo | null
): PartBuildInfo {
	return {
		version: picked.version ?? null,
		commit: picked.commit ?? fallback?.commit ?? null,
		branch: picked.branch ?? fallback?.branch ?? null,
		pr: picked.pr ?? null,
		recordedAt: picked.recordedAt ?? null
	};
}

function pickBuild(
	list: readonly PartBuildRecord[] | undefined,
	part: string,
	fallback: PartBuildInfo | null
): PartBuildInfo | null {
	const picked = list?.find((r) => r.part === part) ?? list?.find((r) => !r.part);
	return picked ? normalizeBuildInfo(picked, fallback) : fallback;
}

function snapshotHead(gitSnapshot?: ExploreGitSnapshot | null) {
	return { commit: gitSnapshot?.head?.commit ?? null, branch: gitSnapshot?.head?.branch ?? null };
}

function currentGitHead(root?: string, gitSnapshot?: ExploreGitSnapshot | null) {
	const gitRoot = root ? findGitRoot(root) : null;
	if (!gitRoot) return snapshotHead(gitSnapshot);
	const commit = resolveInternalRef(gitRoot, 'HEAD');
	const raw = tryGit(gitRoot, ['branch', '--show-current']);
	const branch = raw?.trim() || (isMainRef(resolveMainRef(gitRoot)) ? 'main' : null);
	return { commit, branch };
}

function snapshotRows(snapshot: LiveProjectPartsSnapshot) {
	const ui = (r: LiveProjectPartsSnapshot['pages'][number], kind: 'page' | 'component') => ({
		id: r.name,
		kind,
		group: r.group,
		status: r.status,
		usedBy: r.usedBy
	});
	return [
		...snapshot.pages.map((p) => ui(p, 'page')),
		...snapshot.components.map((c) => ui(c, 'component')),
		...snapshot.factories.map((f) => ({
			id: f.name,
			kind: 'factory' as const,
			group: f.group,
			status: f.status,
			usedBy: f.usedBy
		}))
	];
}

function resolveState(
	inCode: boolean,
	isBuilding: boolean,
	cmp: PartComparisonRecord | null
): PartBuildState {
	if (isBuilding) return 'building';
	if (!inCode) return 'not-built';
	if (cmp && cmp.matchPercent < MATCH_THRESHOLD) return 'built-differs';
	return 'built-matching';
}

function clampPercent(value: number): number {
	return Math.max(0, Math.min(100, Math.round(value)));
}

function buildEntry(
	row: ReturnType<typeof snapshotRows>[number],
	building: Set<string>,
	options: ReadBuiltStatusOptions,
	fallback: PartBuildInfo | null,
	designMatches: Map<string, PartDesignMatchSummary>
): PartBuiltEntry {
	const designMatch = designMatches.get(row.id) ?? null;
	const cmp =
		pickComparison(options.comparisons, row.id) ??
		(designMatch
			? {
					part: row.id,
					matchPercent: designMatch.finalMatchPercent,
					comparedAt: designMatch.recordedAt
				}
			: null);
	const status = resolveState(BUILT_STATUSES.has(row.status), building.has(row.id), cmp);
	const built = isBuiltState(status);
	const connected = row.kind === 'page' ? built || row.usedBy.length > 0 : row.usedBy.length > 0;
	return {
		id: row.id,
		kind: row.kind,
		group: row.group,
		status,
		connected,
		connectionNote: built && !connected ? 'Built, not connected' : null,
		build: status === 'not-built' ? null : pickBuild(options.builds, row.id, fallback),
		matchPercent: cmp ? clampPercent(cmp.matchPercent) : null,
		comparisonStatus: cmp ? 'compared' : 'not-compared',
		comparisonNote: cmp ? null : 'Not compared',
		...(designMatch ? { designMatch } : {}),
		percentBuilt: null,
		builtParts: null,
		totalParts: null,
		stillToBuild: []
	};
}

function rollupPage(
	entry: PartBuiltEntry,
	entries: PartBuiltEntry[],
	usedBy: ReadonlyMap<string, readonly string[]>
): PartBuiltEntry {
	if (entry.kind !== 'page') return entry;
	const kids = entries.filter(
		(o) => o.kind !== 'page' && (usedBy.get(o.id) ?? []).includes(entry.id)
	);
	if (!kids.length) {
		const done = isBuiltState(entry.status) ? 1 : 0;
		const stillToBuild: PartBuiltChildRef[] = done
			? []
			: [{ id: entry.id, kind: 'page', status: entry.status }];
		return { ...entry, builtParts: done, totalParts: 1, percentBuilt: done * 100, stillToBuild };
	}
	const done = kids.filter((c) => isBuiltState(c.status)).length;
	const percentBuilt = Math.round((done / kids.length) * 100);
	const stillToBuild = kids
		.filter((c) => !isBuiltState(c.status))
		.map((c) => ({ id: c.id, kind: c.kind, status: c.status }));
	const status =
		percentBuilt < 100 && entry.status === 'built-matching' ? 'built-differs' : entry.status;
	return {
		...entry,
		status,
		builtParts: done,
		totalParts: kids.length,
		percentBuilt,
		stillToBuild
	};
}

function summarizeBuilt(
	project: string,
	commit: string | null,
	branch: string | null,
	parts: PartBuiltEntry[]
): ProjectBuiltResponse {
	const built = parts.filter((e) => isBuiltState(e.status));
	const connectedParts = built.filter((e) => e.connected).length;
	const compared = parts.filter((e) => e.matchPercent !== null);
	const matchPercent = compared.length
		? Math.round(compared.reduce((s, e) => s + (e.matchPercent ?? 0), 0) / compared.length)
		: null;
	return {
		project,
		commit,
		branch,
		totalParts: parts.length,
		builtParts: built.length,
		connectedParts,
		notConnectedParts: built.length - connectedParts,
		percentBuilt: parts.length ? Math.round((built.length / parts.length) * 100) : 0,
		matchPercent,
		comparisonStatus: compared.length ? 'compared' : 'not-compared',
		comparisonNote: compared.length ? null : 'Not compared',
		parts
	};
}

/** Compute real per-part, per-page and project build status from catalog, builds and comparisons. */
export function readBuiltStatus(
	options: ReadBuiltStatusOptions
): ExplorerReadResult<ProjectBuiltResponse> {
	const project = options.project.trim();
	if (!SAFE_PROJECT_RE.test(project)) {
		return { ok: false, code: 'INVALID_PROJECT', message: 'Invalid project identifier.' };
	}
	if (project.toLowerCase() !== options.snapshot.project.toLowerCase()) {
		return {
			ok: false,
			code: 'PROJECT_NOT_FOUND',
			message: `Project "${project}" was not found.`
		};
	}
	const head = currentGitHead(options.root, options.gitSnapshot);
	const commit = options.commit ?? head.commit;
	const branch = options.branch ?? head.branch;
	const fallback =
		commit || branch ? { version: null, commit, branch, pr: null, recordedAt: null } : null;
	const rows = snapshotRows(options.snapshot);
	const usedBy = new Map(rows.map((r) => [r.id, r.usedBy]));
	const building = new Set(options.buildingParts ?? []);
	// Records sit at the checkout root; a dev server runs from packages/hub.
	const records = options.root ? (findGitRoot(options.root) ?? options.root) : undefined;
	const designMatches = resolveDesignMatchMap(records, options.designMatchReports);
	const initial = rows.map((r) => buildEntry(r, building, options, fallback, designMatches));
	const runs = readTestRuns(records);
	const parts = initial.map((e) => ({
		...rollupPage(e, initial, usedBy),
		...(runs.has(e.id) ? { testRun: runs.get(e.id) } : {})
	}));
	return { ok: true, data: summarizeBuilt(project, commit, branch, parts) };
}
