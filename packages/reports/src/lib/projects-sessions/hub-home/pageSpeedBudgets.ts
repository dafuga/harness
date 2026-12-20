import type {
	PageBudgetMetric,
	PageBudgetWarning,
	PageDeviceMeasures,
	PagePerformanceBudgets,
	PageSpeedData,
	PageSpeedLegacyDevice
} from './pageSpeedProjection.types';

const LEGACY_DEVICES: readonly PageSpeedLegacyDevice[] = ['Mac', 'Web', 'iPhone'];
const SAFE_NAME_RE = /^[A-Za-z0-9._:/-]{1,96}$/;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const UNSAFE_TEXT_RE =
	/(?:https?|wss?|ftp|file|data):\/\/|[?#]|@[A-Za-z0-9.-]+|^\/[A-Za-z]|^[A-Za-z]:\\|\b(?:token|api[_-]?key|secret|password|passwd|auth|bearer|cookie|session)=|\beyJ[A-Za-z0-9_-]{8,}/i;

const BUDGET_CHECKS: Array<
	[PageBudgetMetric, string, 'bytes' | 'ms' | 'requests', keyof PageDeviceMeasures]
> = [
	['transferBytes', 'Transfer size', 'bytes', 'transferBytes'],
	['decodedBytes', 'Decoded size', 'bytes', 'decodedBytes'],
	['requestCount', 'Request count', 'requests', 'requestCount'],
	['loadMs', 'Load time', 'ms', 'loadMs'],
	['renderMs', 'Render time', 'ms', 'renderMs'],
	['lcpMs', 'LCP', 'ms', 'lcpMs'],
	['fcpMs', 'FCP', 'ms', 'fcpMs'],
	['ttfbMs', 'TTFB', 'ms', 'ttfbMs'],
	['interactionMs', 'Interaction', 'ms', 'interactionMs']
];

function metricNumber(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function budgetLimit(metric: PageBudgetMetric, value: unknown): number | null {
	if (typeof value !== 'number' || !Number.isFinite(value) || value <= 0) return null;
	if (metric === 'requestCount' && !Number.isInteger(value)) return null;
	return value;
}

/** @pure Return a sanitized operation/id name or null when unsafe or a host path/URL. */
export function safePageSpeedName(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const trimmed = value.trim();
	if (!trimmed || UNSAFE_TEXT_RE.test(trimmed)) return null;
	if (!SAFE_NAME_RE.test(trimmed) || FORBIDDEN_KEYS.has(trimmed)) return null;
	return trimmed;
}

function checkLegacyLoad(data: PageSpeedData, limit: number, warnings: PageBudgetWarning[]): void {
	if (!data.loadSeconds) return;
	for (const device of LEGACY_DEVICES) {
		const sec = metricNumber(data.loadSeconds[device]);
		if (sec !== null && sec * 1000 > limit) {
			warnings.push({
				metric: 'loadMs',
				device,
				measured: Math.round(sec * 1000),
				limit,
				reason: 'exceeded',
				unit: 'ms',
				label: 'Load time'
			});
		}
	}
}

function checkDeviceRow(
	row: PageDeviceMeasures,
	budgets: PagePerformanceBudgets,
	warnings: PageBudgetWarning[]
): void {
	for (const [metric, label, unit, field] of BUDGET_CHECKS) {
		const limit = budgetLimit(metric, budgets[metric as keyof PagePerformanceBudgets]);
		const measured = metricNumber(row[field]);
		if (limit !== null && measured !== null && measured > limit) {
			warnings.push({
				metric,
				device: row.device,
				measured,
				limit,
				reason: 'exceeded',
				unit,
				label
			});
		}
	}
	const callLimit = budgetLimit('callMs', budgets.callMs);
	if (callLimit === null) return;
	for (const call of row.calls) {
		const duration = metricNumber(call.durationMs);
		if (duration !== null && duration > callLimit) {
			warnings.push({
				metric: 'callMs',
				device: row.device,
				measured: duration,
				limit: callLimit,
				reason: 'exceeded',
				unit: 'ms',
				label: `${call.kind} call`,
				operation: safePageSpeedName(call.name) ?? undefined
			});
		}
	}
}

function checkSizeAndBundle(data: PageSpeedData, warnings: PageBudgetWarning[]): void {
	const sizeKB = metricNumber(data.sizeKB);
	const budgetKB = budgetLimit('sizeKB', data.budgetKB);
	if (sizeKB !== null && budgetKB !== null && sizeKB > budgetKB) {
		warnings.push({
			metric: 'sizeKB',
			measured: sizeKB,
			limit: budgetKB,
			reason: 'exceeded',
			unit: 'KB',
			label: 'Page size'
		});
	}
	const bundleBytes = metricNumber(data.bundleBytes);
	const bundleLimit = budgetLimit('bundleBytes', data.budgets?.bundleBytes);
	if (bundleBytes !== null && bundleLimit !== null && bundleBytes > bundleLimit) {
		warnings.push({
			metric: 'bundleBytes',
			measured: bundleBytes,
			limit: bundleLimit,
			reason: 'exceeded',
			unit: 'bytes',
			label: 'Bundle size'
		});
	}
}

/** @pure Evaluate declared budgets against real current measurements; absent values never warn. */
export function evaluatePageBudgets(data?: PageSpeedData): PageBudgetWarning[] {
	if (!data) return [];
	const warnings: PageBudgetWarning[] = [];
	checkSizeAndBundle(data, warnings);
	const budgets = data.budgets;
	if (!budgets) return warnings;
	const loadLimit = budgetLimit('loadMs', budgets.loadMs);
	if (!data.current?.length && loadLimit !== null) checkLegacyLoad(data, loadLimit, warnings);
	for (const row of data.current ?? []) checkDeviceRow(row, budgets, warnings);
	return warnings;
}
