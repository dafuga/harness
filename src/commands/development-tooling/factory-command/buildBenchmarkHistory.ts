// @harness-uid u_kw7hf3onif
import { existsSync, lstatSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { aggregateHistoryRows, COMMIT_SHA_RE, e2eHistoryRowV1Schema } from './buildBenchmarkSchema';
import type {
	BenchmarkManifestModule,
	BuildBenchmarkModuleInput,
	BuildTargetMetrics,
	E2eHistoryRowV1
} from './buildBenchmark.types';

function badRequest(message: string): never {
	throw Object.assign(new Error(message), { code: 'INVALID_BUILD_REQUEST' });
}

/** Matches PR #2696's `pageHistoryDirectory` (`~/.local/state/harness/page-speed`). */
export function pageHistoryDirectory(home = homedir()): string {
	return join(home, '.local', 'state', 'harness', 'page-speed');
}

function toKebab(value: string): string {
	return value
		.replace(/([a-z0-9])([A-Z])/g, '$1-$2')
		.replace(/[_\s]+/g, '-')
		.toLowerCase();
}

function suiteApp(suite: string | undefined): string | undefined {
	return suite ? suite.replace(/-.*/, '').toLowerCase() : undefined;
}

function pageSlug(pageId: string): string {
	const stripped = pageId.replace(/Page$/i, '');
	return toKebab(stripped || pageId);
}

/** Match PR #2696 `<app>/<route>` pageIds (e.g. `hub/home`, `hub/projects/:id`) or exact IDs. */
export function matchesHistoryPageId(
	rowPageId: string,
	targetPageId: string,
	suite?: string
): boolean {
	if (rowPageId === targetPageId) return true;
	const app = suiteApp(suite);
	const slug = pageSlug(targetPageId);
	if (app) return rowPageId === `${app}/${slug}` || rowPageId.startsWith(`${app}/${slug}/`);
	return rowPageId.endsWith(`/${slug}`);
}

/** Match module rows from the same v1 JSONL history (exact ID or `<app>/modules/<slug>` etc.). */
export function matchesHistoryModuleId(
	rowPageId: string,
	mod: BenchmarkManifestModule,
	suite?: string
): boolean {
	if (rowPageId === mod.targetId) return true;
	const app = suiteApp(suite);
	const slug = toKebab(mod.targetId);
	const candidates = app
		? [
				`${app}/modules/${slug}`,
				`${app}/module/${slug}`,
				`${app}/components/${slug}`,
				`${app}/${slug}`
			]
		: [`modules/${slug}`, `module/${slug}`, `components/${slug}`];
	return candidates.includes(rowPageId);
}

/** Strictly read and parse every v1 row in a regular (non-symlink) JSONL history file. */
export function readHistoryJsonlRows(historyPath: string): E2eHistoryRowV1[] {
	if (!existsSync(historyPath)) badRequest('Benchmark history file not found');
	if (lstatSync(historyPath).isSymbolicLink()) {
		badRequest('Refusing symlinked benchmark history file');
	}
	return readFileSync(historyPath, 'utf8')
		.split(/\r?\n/)
		.filter((line) => line.trim().length > 0)
		.map((line) => e2eHistoryRowV1Schema.parse(JSON.parse(line)));
}

export interface HistoryBundleMatch {
	commit: string | null;
	pageId: string;
	suite?: string;
	device?: E2eHistoryRowV1['device'];
	modules?: BenchmarkManifestModule[];
}

export interface HistoryBundleResult {
	matchedPageRows: number;
	pageMetrics: BuildTargetMetrics | null;
	modules: BuildBenchmarkModuleInput[];
}

/** Aggregate exact-commit page and module rows through the single v1 history engine. */
export function selectHistoryBundle(
	rows: E2eHistoryRowV1[],
	match: HistoryBundleMatch
): HistoryBundleResult {
	if (!match.commit || !COMMIT_SHA_RE.test(match.commit)) {
		return { matchedPageRows: 0, pageMetrics: null, modules: [] };
	}
	const scoped = rows.filter(
		(row) =>
			row.commit === match.commit && (match.device === undefined || row.device === match.device)
	);
	const pageRows = scoped.filter((row) =>
		matchesHistoryPageId(row.pageId, match.pageId, match.suite)
	);
	const modules: BuildBenchmarkModuleInput[] = [];
	for (const mod of match.modules ?? []) {
		const modRows = scoped.filter((row) => matchesHistoryModuleId(row.pageId, mod, match.suite));
		if (modRows.length === 0) continue;
		modules.push({
			targetId: mod.targetId,
			...(mod.sourcePath ? { sourcePath: mod.sourcePath } : {}),
			metrics: aggregateHistoryRows(modRows)
		});
	}
	return {
		matchedPageRows: pageRows.length,
		pageMetrics: pageRows.length > 0 ? aggregateHistoryRows(pageRows) : null,
		modules
	};
}

/** Merge history-derived module metrics with explicit overrides keyed by `targetId`. */
export function mergeBenchmarkModules(
	fromHistory: BuildBenchmarkModuleInput[],
	explicit: BuildBenchmarkModuleInput[]
): BuildBenchmarkModuleInput[] {
	const map = new Map<string, BuildBenchmarkModuleInput>();
	for (const mod of [...fromHistory, ...explicit]) map.set(mod.targetId, mod);
	return [...map.values()];
}

/** Snapshot existing `.jsonl` basenames in the PR #2696 page-speed history directory. */
export function snapshotHistoryFiles(historyDir: string): Set<string> {
	if (!existsSync(historyDir)) return new Set();
	if (lstatSync(historyDir).isSymbolicLink()) badRequest('Refusing symlinked page-speed directory');
	return new Set(readdirSync(historyDir).filter((name) => name.endsWith('.jsonl')));
}

/** Read only newly created PR #2696 `.jsonl` files matching the exact generated commit. */
export function readNewHistoryBundle(
	historyDir: string,
	before: Set<string>,
	match: HistoryBundleMatch
): { bundle: HistoryBundleResult; historyFiles: string[] } {
	if (!existsSync(historyDir)) {
		return { bundle: { matchedPageRows: 0, pageMetrics: null, modules: [] }, historyFiles: [] };
	}
	if (lstatSync(historyDir).isSymbolicLink()) badRequest('Refusing symlinked page-speed directory');
	const created = readdirSync(historyDir)
		.filter((name) => name.endsWith('.jsonl') && !before.has(name))
		.sort();
	const rows = created.flatMap((name) => readHistoryJsonlRows(join(historyDir, name)));
	return { bundle: selectHistoryBundle(rows, match), historyFiles: created };
}
