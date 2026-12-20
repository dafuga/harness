import { lstatSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
	aggregatePageSpeedHistory,
	evaluatePageBudgets,
	parsePageSpeedHistoryJsonl
} from '$reports/lib/projects-sessions/hub-home/pageSpeedProjection';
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

function sanitizeBudgets(raw: unknown): PagePerformanceBudgets | undefined {
	if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return undefined;
	const input = raw as Record<string, unknown>;
	const out: PagePerformanceBudgets = {};
	let count = 0;
	for (const key of BUDGET_KEYS) {
		const value = input[key];
		if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
			out[key] = value;
			count += 1;
		}
	}
	return count > 0 ? out : undefined;
}

/** Read validated per-page budgets from a regular JSON file, rejecting symlinks or oversized files. */
export function readPageSpeedBudgets(
	budgetsFile: string | undefined,
	maxBytes = DEFAULT_MAX_FILE_BYTES
): Map<string, PagePerformanceBudgets> {
	const result = new Map<string, PagePerformanceBudgets>();
	if (!budgetsFile) return result;
	const loaded = readRegularFileText(budgetsFile, maxBytes);
	if (!loaded) return result;
	try {
		const parsed = JSON.parse(loaded.text) as unknown;
		if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) return result;
		for (const [pageId, entry] of Object.entries(parsed as Record<string, unknown>)) {
			if (pageId === '__proto__' || pageId === 'constructor' || pageId === 'prototype') continue;
			const sanitized = sanitizeBudgets(entry);
			if (sanitized) result.set(pageId, sanitized);
		}
	} catch {
		// Corrupt budget files yield no invented limits.
	}
	return result;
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
			.sort();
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
		rows.push(...parsePageSpeedHistoryJsonl(loaded.text, options.pageId));
	}
	return rows;
}

/** Read and project aggregated PageSpeed data keyed by stable pageId. */
export function readPageSpeedMeasures(options: ReadPageSpeedOptions): Map<string, PageSpeedData> {
	const rows = readPageSpeedHistoryRows(options);
	const aggregated = aggregatePageSpeedHistory(rows);
	const budgetsMap = readPageSpeedBudgets(options.budgetsFile, options.maxFileBytes);
	const pageIds = new Set<string>([...aggregated.keys(), ...budgetsMap.keys()]);
	const result = new Map<string, PageSpeedData>();
	for (const pageId of pageIds) {
		if (options.pageId && pageId !== options.pageId) continue;
		const entry = aggregated.get(pageId);
		const budgets = budgetsMap.get(pageId);
		const data: PageSpeedData = {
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
