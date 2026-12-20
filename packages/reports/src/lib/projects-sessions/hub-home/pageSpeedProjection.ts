import type {
	AggregatedPageSpeed,
	PageDeviceMeasures,
	PageSpeedCallSample,
	PageSpeedDevice,
	PageSpeedHistoryRow,
	PageSpeedTrendPoint
} from './pageSpeedProjection.types';

export { evaluatePageBudgets } from './pageSpeedBudgets';
import { safePageSpeedName } from './pageSpeedBudgets';

const FULL_SHA_RE = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const ISO_UTC_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?Z$/;
const DEVICES: readonly PageSpeedDevice[] = ['desktop', 'tablet', 'mobile'];

function isRecord(value: unknown): value is Record<string, unknown> {
	return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeMetric(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

function safePositiveInt(value: unknown): number | null {
	return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : null;
}

function isDevice(value: unknown): value is PageSpeedDevice {
	return value === 'desktop' || value === 'tablet' || value === 'mobile';
}

function parseCalls(raw: unknown): PageSpeedCallSample[] | null {
	if (!Array.isArray(raw)) return null;
	const out: PageSpeedCallSample[] = [];
	for (const entry of raw) {
		if (!isRecord(entry)) return null;
		if (entry.kind !== 'factory' && entry.kind !== 'api') return null;
		const name = safePageSpeedName(entry.name);
		if (!name) continue;
		out.push({ kind: entry.kind, name, durationMs: safeMetric(entry.durationMs) });
	}
	return out;
}

function safeCommit(value: unknown): string {
	return typeof value === 'string' && FULL_SHA_RE.test(value) ? value : '';
}

function safeUtcIso(value: unknown): string {
	return typeof value === 'string' && ISO_UTC_RE.test(value) && !Number.isNaN(Date.parse(value))
		? value
		: '';
}

function parseRowHeader(raw: Record<string, unknown>) {
	const runId = safePageSpeedName(raw.runId);
	const pageId = safePageSpeedName(raw.pageId);
	const commit = safeCommit(raw.commit);
	const recordedAt = safeUtcIso(raw.recordedAt);
	const width = safePositiveInt(raw.width);
	const height = safePositiveInt(raw.height);
	if (!runId || !pageId || !commit || !recordedAt || !isDevice(raw.device) || !width || !height) {
		return null;
	}
	return { runId, pageId, commit, recordedAt, device: raw.device, width, height };
}

/** @pure Validate one E2E history v1 row, rejecting raw URLs, credentials and short SHAs. */
export function parsePageSpeedHistoryRow(raw: unknown): PageSpeedHistoryRow | null {
	if (!isRecord(raw) || raw.version !== 1) return null;
	const header = parseRowHeader(raw);
	const calls = parseCalls(raw.calls ?? []);
	if (!header || !calls) return null;
	return {
		version: 1,
		...header,
		loadMs: safeMetric(raw.loadMs),
		renderMs: safeMetric(raw.renderMs),
		bundleBytes: safeMetric(raw.bundleBytes),
		ttfbMs: safeMetric(raw.ttfbMs),
		fcpMs: safeMetric(raw.fcpMs),
		lcpMs: safeMetric(raw.lcpMs),
		interactionMs: safeMetric(raw.interactionMs),
		calls,
		transferBytes: safeMetric(raw.transferBytes),
		decodedBytes: safeMetric(raw.decodedBytes),
		requestCount: safeMetric(raw.requestCount)
	};
}

/** @pure Parse JSONL E2E history rows, skipping malformed lines without throwing. */
export function parsePageSpeedHistoryJsonl(jsonl: string, pageId?: string): PageSpeedHistoryRow[] {
	if (!jsonl) return [];
	const rows: PageSpeedHistoryRow[] = [];
	for (const line of jsonl.split(/\r?\n/)) {
		const trimmed = line.trim();
		if (!trimmed) continue;
		try {
			const row = parsePageSpeedHistoryRow(JSON.parse(trimmed));
			if (row && (!pageId || row.pageId === pageId)) rows.push(row);
		} catch {
			// Malformed JSONL lines are dropped; never invent fallback readings.
		}
	}
	return rows;
}

function medianOf(values: (number | null)[]): number | null {
	const valid = values.filter((v): v is number => v !== null).sort((a, b) => a - b);
	if (!valid.length) return null;
	const mid = Math.floor(valid.length / 2);
	return valid.length % 2 === 1 ? valid[mid] : (valid[mid - 1] + valid[mid]) / 2;
}

function mergeCalls(rows: PageSpeedHistoryRow[]): PageSpeedCallSample[] {
	const byKey = new Map<string, PageSpeedCallSample>();
	for (const row of rows) {
		for (const call of row.calls) {
			const key = `${call.kind}:${call.name}`;
			const prev = byKey.get(key);
			const nextMs =
				call.durationMs === null
					? (prev?.durationMs ?? null)
					: Math.max(prev?.durationMs ?? 0, call.durationMs);
			byKey.set(key, { kind: call.kind, name: call.name, durationMs: nextMs });
		}
	}
	return [...byKey.values()];
}

function toTrendPoint(rows: PageSpeedHistoryRow[]): PageSpeedTrendPoint {
	const latest = [...rows].sort((a, b) => Date.parse(b.recordedAt) - Date.parse(a.recordedAt))[0];
	const calls = mergeCalls(rows);
	const durations = calls.map((c) => c.durationMs).filter((d): d is number => d !== null);
	return {
		commit: latest.commit,
		recordedAt: latest.recordedAt,
		device: latest.device,
		width: latest.width,
		height: latest.height,
		samples: rows.length,
		loadMs: medianOf(rows.map((r) => r.loadMs ?? null)),
		renderMs: medianOf(rows.map((r) => r.renderMs ?? null)),
		ttfbMs: medianOf(rows.map((r) => r.ttfbMs)),
		fcpMs: medianOf(rows.map((r) => r.fcpMs)),
		lcpMs: medianOf(rows.map((r) => r.lcpMs)),
		interactionMs: medianOf(rows.map((r) => r.interactionMs)),
		transferBytes: medianOf(rows.map((r) => r.transferBytes)),
		decodedBytes: medianOf(rows.map((r) => r.decodedBytes)),
		requestCount: medianOf(rows.map((r) => r.requestCount)),
		maxCallMs: durations.length ? Math.max(...durations) : null
	};
}

/** @pure Aggregate E2E history rows per pageId, device and commit (chronological trend). */
export function aggregatePageSpeedHistory(
	rows: PageSpeedHistoryRow[]
): Map<string, AggregatedPageSpeed> {
	const byPage = new Map<string, Map<string, PageSpeedHistoryRow[]>>();
	for (const row of rows) {
		const groups = byPage.get(row.pageId) ?? new Map<string, PageSpeedHistoryRow[]>();
		const key = `${row.device}:${row.commit}`;
		const bucket = groups.get(key) ?? [];
		bucket.push(row);
		groups.set(key, bucket);
		byPage.set(row.pageId, groups);
	}
	const result = new Map<string, AggregatedPageSpeed>();
	for (const [pageId, groups] of byPage) {
		const history = [...groups.values()]
			.map(toTrendPoint)
			.sort((a, b) => Date.parse(a.recordedAt) - Date.parse(b.recordedAt));
		const current: PageDeviceMeasures[] = [];
		for (const device of DEVICES) {
			const latest = [...history].reverse().find((p) => p.device === device);
			if (!latest) continue;
			const bucket = groups.get(`${device}:${latest.commit}`) ?? [];
			const { maxCallMs: _max, ...rest } = latest;
			current.push({ ...rest, calls: mergeCalls(bucket) });
		}
		result.set(pageId, { current, history });
	}
	return result;
}
