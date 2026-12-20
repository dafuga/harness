import type { ExplorerUiPartSummary } from './readLiveProjectParts.types';
import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import {
	aggregatePageSpeedHistory,
	evaluatePageBudgets,
	parsePageSpeedHistoryJsonl
} from '../../../../reports/src/lib/projects-sessions/hub-home/pageSpeedProjection';
import type {
	PagePerformanceBudgets,
	PageSpeedData,
	PageSpeedHistoryRow
} from '$reports/lib/projects-sessions/hub-home/pageSpeedProjection.types';
import type { ReadPageSpeedOptions } from './readPageSpeedMeasures.types';

const DEFAULT_MAX_FILE_BYTES = 1_048_576;
const DEFAULT_MAX_TOTAL_BYTES = 4_194_304;
const BUDGET_KEYS: readonly (keyof PagePerformanceBudgets)[] = [
	'transferBytes',
	'decodedBytes',
	'bundleBytes',
	'requestCount',
	'loadMs',
	'renderMs',
	'lcpMs',
	'fcpMs',
	'ttfbMs',
	'interactionMs',
	'callMs'
];

function isRegularDirectory(dirPath: string): boolean {
	try {
		return lstatSync(dirPath).isDirectory();
	} catch {
		return false;
	}
}

function readRegularFileText(
	filePath: string,
	maxBytes: number
): { text: string; bytes: number } | null {
	try {
		const info = lstatSync(filePath);
		if (!info.isFile() || info.size < 0 || info.size > maxBytes) return null;
		return { text: readFileSync(filePath, 'utf8'), bytes: info.size };
	} catch {
		return null;
	}
}

function validBudgetValue(key: keyof PagePerformanceBudgets, value: unknown): number | null {
	if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
	if (key === 'requestCount' && !Number.isInteger(value)) return null;
	return value;
}

function sanitizeBudgets(raw: unknown): PagePerformanceBudgets | undefined {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
	const input = raw as Record<string, unknown>;
	const out: PagePerformanceBudgets = {};
	let count = 0;
	for (const key of BUDGET_KEYS) {
		const value = validBudgetValue(key, input[key]);
		if (value === null) continue;
		out[key] = value;
		count += 1;
	}
	return count > 0 ? out : undefined;
}

function parseBudgetRecord(
	record: Record<string, unknown>,
	defaultPageId?: string
): Map<string, PagePerformanceBudgets> {
	const result = new Map<string, PagePerformanceBudgets>();
	if (record.schemaVersion === 1) {
		const pageBudgets = defaultPageId ? sanitizeBudgets(record.page) : undefined;
		if (defaultPageId && pageBudgets) result.set(defaultPageId, pageBudgets);
		return result;
	}
	for (const [pageId, entry] of Object.entries(record)) {
		if (pageId === '__proto__' || pageId === 'constructor' || pageId === 'prototype') continue;
		const sanitized = sanitizeBudgets(entry);
		if (sanitized) result.set(pageId, sanitized);
	}
	return result;
}

/** Read validated per-page budgets from a regular JSON file, rejecting symlinks or oversized files. */
export function readPageSpeedBudgets(
	budgetsFile: string | undefined,
	maxBytes = DEFAULT_MAX_FILE_BYTES,
	defaultPageId?: string
): Map<string, PagePerformanceBudgets> {
	const loaded = budgetsFile ? readRegularFileText(budgetsFile, maxBytes) : null;
	if (!loaded) return new Map();
	try {
		const parsed = JSON.parse(loaded.text) as unknown;
		if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return new Map();
		return parseBudgetRecord(parsed as Record<string, unknown>, defaultPageId);
	} catch {
		return new Map();
	}
}

function catalogPageId(id: string) {
	const [app, route] = id.split('/');
	if (app !== 'hub' || !route) return id;
	if (route === 'sign-in' || route === 'signin') return 'SignInPage';
	if (route === 'reminders' || route === 'scheduled') return 'SchedulesPage';
	if (
		!/^(home|tasks|schedules|agents|projects|plans|prototype|vault|settings|computers|app)$/.test(
			route
		)
	)
		return id;
	return route[0].toUpperCase() + route.slice(1) + 'Page';
}

/** Read validated E2E history v1 JSONL rows without following symlinks or exceeding byte caps. */
export function readPageSpeedHistoryRows(options: ReadPageSpeedOptions): PageSpeedHistoryRow[] {
	const maxFile = options.maxFileBytes ?? DEFAULT_MAX_FILE_BYTES;
	const maxTotal = options.maxTotalBytes ?? DEFAULT_MAX_TOTAL_BYTES;
	if (!isRegularDirectory(options.historyDir) || maxFile <= 0 || maxTotal <= 0) return [];
	let entries: string[];
	try {
		entries = readdirSync(options.historyDir)
			.filter((name) => name.endsWith('.jsonl'))
			.sort()
			.reverse();
	} catch {
		return [];
	}
	const rows: PageSpeedHistoryRow[] = [];
	let totalBytes = 0;
	for (const name of entries) {
		const remaining = maxTotal - totalBytes;
		if (remaining <= 0) break;
		const loaded = readRegularFileText(
			join(options.historyDir, name),
			Math.min(maxFile, remaining)
		);
		if (!loaded) continue;
		totalBytes += loaded.bytes;
		for (const row of parsePageSpeedHistoryJsonl(loaded.text)) {
			const pageId = catalogPageId(row.pageId);
			if (!options.pageId || options.pageId === pageId) rows.push({ ...row, pageId });
		}
	}
	return rows.sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
}

/** Read and project aggregated PageSpeed data keyed by stable pageId. */
export function readPageSpeedMeasures(options: ReadPageSpeedOptions): Map<string, PageSpeedData> {
	const rows = readPageSpeedHistoryRows(options);
	const aggregated = aggregatePageSpeedHistory(rows);
	const budgetsMap = readPageSpeedBudgets(
		options.budgetsFile,
		options.maxFileBytes,
		options.pageId ?? '*'
	);
	const defaults = budgetsMap.get('*');
	budgetsMap.delete('*');
	const pageIds = new Set<string>([...aggregated.keys(), ...budgetsMap.keys()]);
	const latestBundles = new Map<string, { recordedAt: string; bytes: number | null }>();
	for (const row of rows) {
		const prev = latestBundles.get(row.pageId);
		if (!prev || Date.parse(row.recordedAt) > Date.parse(prev.recordedAt))
			latestBundles.set(row.pageId, { recordedAt: row.recordedAt, bytes: row.bundleBytes ?? null });
	}
	const result = new Map<string, PageSpeedData>();
	for (const pageId of pageIds) {
		if (options.pageId && pageId !== options.pageId) continue;
		const entry = aggregated.get(pageId);
		const budgets = budgetsMap.get(pageId) ?? defaults;
		const bundleBytes = latestBundles.get(pageId)?.bytes;
		const data: PageSpeedData = {
			...(bundleBytes != null ? { bundleBytes } : {}),
			...(budgets ? { budgets } : {}),
			...(entry?.current.length ? { current: entry.current } : {}),
			...(entry?.history.length ? { history: entry.history } : {})
		};
		const warnings = evaluatePageBudgets(data);
		if (warnings.length) data.warnings = warnings;
		result.set(pageId, data);
	}
	return result;
}

export function withPageSpeed(
	root: string,
	pages: ExplorerUiPartSummary[],
	options?: ReadPageSpeedOptions
) {
	const measures = readPageSpeedMeasures(
		options ?? {
			historyDir:
				process.env.HUB_PAGE_SPEED_HISTORY_DIR ||
				join(homedir(), '.local/state/harness/page-speed'),
			budgetsFile: join(root, 'harness.build.budgets.json')
		}
	);
	return pages.map((page) => {
		const pageSpeed = measures.get(page.name);
		return pageSpeed ? { ...page, pageSpeed } : page;
	});
}
