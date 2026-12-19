import type { E2eBudgetMode } from '../../validators/verification-evidence/E2eConfig.types';
import type {
	BudgetEntry,
	BudgetEvaluationReport,
	BudgetFile,
	BudgetNoiseMargin,
	BudgetRowVerdict,
	BudgetVerdictCounts,
	BudgetVerdictStatus,
	PerfBaselineFile,
	PerfMeasurementStep
} from './e2eBudget.types';

function timeWithMargin(targetMs: number, margin: BudgetNoiseMargin): number {
	const pct = Math.round((targetMs * margin.percent) / 100);
	return targetMs + Math.max(pct, margin.minMs);
}

function bytesWithMargin(
	targetBytes: number,
	margin: BudgetNoiseMargin,
	byteFloor: number
): number {
	const pct = Math.round((targetBytes * margin.percent) / 100);
	return Math.max(targetBytes, byteFloor) + pct;
}

function classifyMetric(
	measured: number,
	target: number,
	warnLimit: number,
	ceiling?: number
): 'pass' | 'warn' | 'known-miss' | 'miss' {
	if (measured <= target) return 'pass';
	if (measured <= warnLimit) return 'warn';
	if (ceiling !== undefined && measured <= ceiling) return 'known-miss';
	return 'miss';
}

const STATUS_RANK: Record<BudgetVerdictStatus, number> = {
	pass: 0,
	warn: 1,
	'known-miss': 2,
	miss: 3,
	missing: 4
};

function worstStatus(a: BudgetVerdictStatus, b: BudgetVerdictStatus): BudgetVerdictStatus {
	return STATUS_RANK[a] >= STATUS_RANK[b] ? a : b;
}

/** Evaluate one budget entry against its measured baseline step. */
export function evaluateBudgetRow(
	entry: BudgetEntry,
	measurement: PerfMeasurementStep | undefined,
	margin: BudgetNoiseMargin,
	byteFloor: number
): BudgetRowVerdict {
	if (!measurement) {
		return {
			engine: entry.engine,
			profile: entry.profile,
			step: entry.step,
			status: entry.warnOnly ? 'warn' : 'missing',
			measuredTimeMs: null,
			targetTimeMs: entry.targetTimeMs,
			measuredBytes: null,
			targetBytes: entry.targetBytes,
			detail: 'No measurement recorded'
		};
	}
	const measuredTime = measurement.medianTimeMs;
	const measuredBytes = measurement.medianTotalBytes;
	const timeStatus = classifyMetric(
		measuredTime,
		entry.targetTimeMs,
		timeWithMargin(entry.targetTimeMs, margin),
		entry.knownMiss?.ceilingTimeMs
	);
	const byteStatus = classifyMetric(
		measuredBytes,
		Math.max(entry.targetBytes, byteFloor),
		bytesWithMargin(entry.targetBytes, margin, byteFloor),
		entry.knownMiss?.ceilingBytes
	);
	let status: BudgetVerdictStatus = worstStatus(timeStatus, byteStatus);
	if (entry.warnOnly && (status === 'miss' || status === 'known-miss')) status = 'warn';
	const detail =
		status === 'known-miss' && entry.knownMiss ? `known-miss (${entry.knownMiss.ticket})` : status;
	return {
		engine: entry.engine,
		profile: entry.profile,
		step: entry.step,
		status,
		measuredTimeMs: measuredTime,
		targetTimeMs: entry.targetTimeMs,
		measuredBytes,
		targetBytes: entry.targetBytes,
		detail
	};
}

function indexMeasurements(
	baselines: readonly PerfBaselineFile[]
): Map<string, PerfMeasurementStep> {
	const map = new Map<string, PerfMeasurementStep>();
	for (const baseline of baselines) {
		for (const step of baseline.steps) {
			map.set(`${baseline.engine}::${step.profile}::${step.step}`, step);
		}
	}
	return map;
}

function countStatuses(rows: readonly BudgetRowVerdict[]): BudgetVerdictCounts {
	const counts: BudgetVerdictCounts = { pass: 0, warn: 0, knownMiss: 0, miss: 0, missing: 0 };
	for (const row of rows) {
		if (row.status === 'pass') counts.pass += 1;
		else if (row.status === 'warn') counts.warn += 1;
		else if (row.status === 'known-miss') counts.knownMiss += 1;
		else if (row.status === 'miss') counts.miss += 1;
		else counts.missing += 1;
	}
	return counts;
}

/** Evaluate all budgets across all supplied engine baselines. */
export function evaluateBudgets(
	budgetFile: BudgetFile,
	baselines: readonly PerfBaselineFile[],
	mode: E2eBudgetMode = 'warn'
): BudgetEvaluationReport {
	const measured = indexMeasurements(baselines);
	const optional = new Set(budgetFile.optionalEngines ?? []);
	const allEntries = [...budgetFile.budgets, ...(budgetFile.downloads ?? [])];
	const presentEngines = new Set(baselines.map((b) => b.engine));
	const rows: BudgetRowVerdict[] = [];

	for (const entry of allEntries) {
		if (optional.has(entry.engine) && !presentEngines.has(entry.engine)) continue;
		const key = `${entry.engine}::${entry.profile}::${entry.step}`;
		rows.push(evaluateBudgetRow(entry, measured.get(key), budgetFile.margin, budgetFile.byteFloor));
	}
	const counts = countStatuses(rows);
	const hasFailure = counts.miss > 0 || counts.missing > 0;
	return {
		mode,
		ok: mode === 'warn' ? true : !hasFailure,
		counts,
		rows,
		generatedAt: new Date().toISOString()
	};
}

function proposeEntry(
	engine: PerfBaselineFile['engine'],
	step: PerfMeasurementStep,
	byteFloor: number
): BudgetEntry {
	return {
		engine,
		profile: step.profile,
		step: step.step,
		targetTimeMs: Math.ceil(step.medianTimeMs * 1.15),
		targetBytes: Math.max(byteFloor, Math.ceil(step.medianTotalBytes * 1.1)),
		warnOnly: step.profile === '3g' ? true : undefined
	};
}

/** Propose a provisional v2 budget file from observed engine baselines. */
export function proposeBudgetFile(
	baselines: readonly PerfBaselineFile[],
	existing?: BudgetFile
): BudgetFile {
	const margin = existing?.margin ?? { percent: 15, minMs: 250 };
	const byteFloor = existing?.byteFloor ?? 4096;
	const budgets = baselines.flatMap((baseline) =>
		baseline.steps.map((step) => proposeEntry(baseline.engine, step, byteFloor))
	);
	return {
		version: 2,
		status: existing?.status ?? 'provisional',
		margin,
		byteFloor,
		optionalEngines: existing?.optionalEngines,
		budgets
	};
}

/** Render a budget evaluation report as a Markdown table. */
export function renderBudgetMarkdown(report: BudgetEvaluationReport): string {
	const header = [
		`# E2E Network Budget Report (${report.mode})`,
		'',
		`Verdict: **${report.ok ? 'PASS' : 'FAIL'}** — pass: ${report.counts.pass}, warn: ${report.counts.warn}, known-miss: ${report.counts.knownMiss}, miss: ${report.counts.miss}, missing: ${report.counts.missing}`,
		'',
		'| Engine | Profile | Step | Time (ms) | Bytes | Status |',
		'| --- | --- | --- | --- | --- | --- |'
	];
	const lines = report.rows.map((row) => {
		const time =
			row.measuredTimeMs === null
				? `— / ${row.targetTimeMs}`
				: `${row.measuredTimeMs} / ${row.targetTimeMs}`;
		const bytes =
			row.measuredBytes === null
				? `— / ${row.targetBytes}`
				: `${row.measuredBytes} / ${row.targetBytes}`;
		return `| ${row.engine} | ${row.profile} | ${row.step} | ${time} | ${bytes} | ${row.detail} |`;
	});
	return [...header, ...lines, ''].join('\n');
}
