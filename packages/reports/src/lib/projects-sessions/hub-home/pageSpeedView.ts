import { shortCommit } from '../../../helpers/strings/shortCommit';
import { evaluatePageBudgets, safePageSpeedName } from './pageSpeedBudgets';
import type {
	DeviceTrendSeries,
	FormattedWarning,
	PageBudgetWarning,
	PageDeviceMeasures,
	PagePerformanceBudgets,
	PageSpeedData,
	PageSpeedDevice,
	PageSpeedTrendPoint,
	TrendBar
} from './pageSpeedProjection.types';

const DEVICE_ORDER: readonly PageSpeedDevice[] = ['desktop', 'tablet', 'mobile'];
const MAX_TREND_COMMITS = 8;

export function formatMetricValue(
	value: number | null | undefined,
	unit: 'KB' | 'bytes' | 'ms' | 'requests'
): string {
	if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) return 'unavailable';
	if (unit === 'bytes') return `${Math.round(value / 1000)} KB`;
	if (unit === 'KB') return `${Math.round(value)} KB`;
	if (unit === 'requests') return `${Math.round(value)} req`;
	return `${Math.round(value)} ms`;
}

function isValidReading(value: number | null | undefined, positiveOnly = false): value is number {
	return (
		typeof value === 'number' && Number.isFinite(value) && (positiveOnly ? value > 0 : value >= 0)
	);
}

function formatLegacySize(sizeKB: number, budgetKB?: number): string {
	return `Page size ${sizeKB} KB${isValidReading(budgetKB, true) ? ` of ${budgetKB} KB allowed` : ''}`;
}

function formatTransferSize(transferBytes: number, limit?: number | null): string {
	const allowed = isValidReading(limit, true)
		? ` of ${formatMetricValue(limit, 'bytes')} allowed`
		: '';
	return `Page size ${formatMetricValue(transferBytes, 'bytes')}${allowed}`;
}

export function formatSizeSummary(data?: PageSpeedData): string {
	if (isValidReading(data?.sizeKB)) return formatLegacySize(data.sizeKB, data.budgetKB);
	const latest = data?.current?.find((row) => row.transferBytes !== null);
	if (latest?.transferBytes != null) {
		return formatTransferSize(latest.transferBytes, data?.budgets?.transferBytes);
	}
	return 'Page size unavailable';
}

export function resolveWarnings(data?: PageSpeedData): PageBudgetWarning[] {
	if (!data) return [];
	if (data.warnings && data.warnings.length > 0) return data.warnings;
	return evaluatePageBudgets(data);
}

export function formatBudgetWarnings(warnings: PageBudgetWarning[]): FormattedWarning[] {
	return warnings.map((w, index) => {
		const op = w.operation ? safePageSpeedName(w.operation) : null;
		const scope = [w.device, op].filter(Boolean).join(' · ');
		const suffix = scope ? ` (${scope})` : '';
		const limitText = formatMetricValue(w.limit, w.unit);
		const text =
			w.reason === 'missing' || w.measured === null
				? `${w.label} missing: limit ${limitText}${suffix}`
				: `${w.label} exceeded: ${formatMetricValue(w.measured, w.unit)} > ${limitText}${suffix}`;
		return { key: `${w.metric}-${w.device ?? 'page'}-${index}`, text };
	});
}

function barWarned(
	point: PageSpeedTrendPoint,
	budgets: PagePerformanceBudgets | undefined
): boolean {
	if (!budgets) return false;
	const checks: Array<[number | null, number | null | undefined]> = [
		[point.transferBytes, budgets.transferBytes],
		[point.decodedBytes, budgets.decodedBytes],
		[point.lcpMs, budgets.lcpMs],
		[point.requestCount, budgets.requestCount]
	];
	return checks.some(
		([val, limit]) =>
			typeof val === 'number' &&
			typeof limit === 'number' &&
			Number.isFinite(limit) &&
			limit > 0 &&
			val > limit
	);
}

function metricValueForPoint(point: PageSpeedTrendPoint, useBytes: boolean): number | null {
	return useBytes ? point.transferBytes : point.lcpMs;
}

function toTrendBar(
	point: PageSpeedTrendPoint,
	useBytes: boolean,
	maxVal: number,
	budgets?: PagePerformanceBudgets
): TrendBar {
	const raw = metricValueForPoint(point, useBytes) ?? 0;
	const metricUnit: 'bytes' | 'ms' = useBytes ? 'bytes' : 'ms';
	const label = shortCommit(point.commit);
	return {
		commit: point.commit,
		shortCommit: label,
		heightPct: Math.max(12, Math.round((raw / maxVal) * 100)),
		warn: barWarned(point, budgets),
		title: `${label}: ${formatMetricValue(raw, metricUnit)} (${point.samples} sample${point.samples === 1 ? '' : 's'})`
	};
}

function buildDeviceSeries(
	device: PageSpeedDevice,
	points: PageSpeedTrendPoint[],
	budgets?: PagePerformanceBudgets
): DeviceTrendSeries | null {
	const recent = points.slice(-MAX_TREND_COMMITS);
	const useBytes = recent.some((p) => p.transferBytes !== null);
	const measured = recent.filter((p) => metricValueForPoint(p, useBytes) !== null);
	if (!measured.length) return null;
	const maxVal = Math.max(1, ...measured.map((p) => metricValueForPoint(p, useBytes) ?? 0));
	const latest = recent[recent.length - 1];
	const viewport =
		latest.width && latest.height ? `${device} (${latest.width}×${latest.height})` : device;
	return {
		device,
		viewport,
		metricLabel: useBytes ? 'transfer size' : 'LCP',
		commitCount: points.length,
		bars: measured.map((point) => toTrendBar(point, useBytes, maxVal, budgets))
	};
}

function groupPointsByDevice(
	history: PageSpeedTrendPoint[]
): Map<PageSpeedDevice, PageSpeedTrendPoint[]> {
	const byDevice = new Map<PageSpeedDevice, PageSpeedTrendPoint[]>();
	for (const point of history) {
		const list = byDevice.get(point.device) ?? [];
		list.push(point);
		byDevice.set(point.device, list);
	}
	return byDevice;
}

export function buildTrendSeries(data?: PageSpeedData): DeviceTrendSeries[] {
	if (!data?.history?.length) return [];
	const byDevice = groupPointsByDevice(data.history);
	return DEVICE_ORDER.flatMap((device) => {
		const points = byDevice.get(device);
		const built = points?.length ? buildDeviceSeries(device, points, data.budgets) : null;
		return built ? [built] : [];
	});
}

export function buildDeviceVitals(row: PageDeviceMeasures): string[] {
	const items: string[] = [
		`TTFB ${formatMetricValue(row.ttfbMs, 'ms')}`,
		`FCP ${formatMetricValue(row.fcpMs, 'ms')}`,
		`LCP ${formatMetricValue(row.lcpMs, 'ms')}`
	];
	if (row.interactionMs !== null) {
		items.push(`INP ${formatMetricValue(row.interactionMs, 'ms')}`);
	}
	if (row.requestCount !== null) {
		items.push(formatMetricValue(row.requestCount, 'requests'));
	}
	return items;
}

export function slowestSafeCall(
	row: PageDeviceMeasures
): { label: string; duration: string } | null {
	let best: { kind: 'factory' | 'api'; name: string; durationMs: number } | null = null;
	for (const call of row.calls) {
		if (call.durationMs === null || !Number.isFinite(call.durationMs) || call.durationMs < 0) {
			continue;
		}
		const name = safePageSpeedName(call.name);
		if (!name) continue;
		if (!best || call.durationMs > best.durationMs) {
			best = { kind: call.kind, name, durationMs: call.durationMs };
		}
	}
	return best
		? { label: `${best.kind} ${best.name}`, duration: formatMetricValue(best.durationMs, 'ms') }
		: null;
}
