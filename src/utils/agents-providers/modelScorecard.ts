import type { ModelRunSignal, QuotaWeightFit, ScorecardTaskKind } from './modelRunSignals.types';
import type {
	BuildScorecardOptions,
	ModelScorecard,
	ModelScorecardRow,
	ScorecardConfidence
} from './modelScorecard.types';

interface TaskRollup {
	itemId: string;
	arm: string;
	model: string;
	effort: string | null;
	taskKind: ScorecardTaskKind;
	runs: number;
	done: boolean;
	finished: boolean;
	firstTryPass: boolean | null;
	totalTokens: number;
	hasTokens: boolean;
	totalEstQuotaPct: number;
	hasEstQuotaPct: boolean;
	totalCostUsd: number;
	hasCostUsd: boolean;
	activeMs: number;
	waitingMs: number;
	timeToDoneMs: number | null;
}

function median(values: readonly number[]): number | null {
	if (!values.length) return null;
	const sorted = [...values].sort((a, b) => a - b);
	const mid = Math.floor(sorted.length / 2);
	return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function confidenceFor(doneTasks: number, totalRuns: number): ScorecardConfidence {
	if (doneTasks >= 15 && totalRuns >= 20) return 'high';
	if (doneTasks >= 5 || totalRuns >= 10) return 'medium';
	return 'low';
}

function groupByItem(signals: readonly ModelRunSignal[]): TaskRollup[] {
	const byItem = new Map<string, ModelRunSignal[]>();
	for (const signal of signals) {
		const list = byItem.get(signal.itemId) ?? [];
		list.push(signal);
		byItem.set(signal.itemId, list);
	}
	const rollups: TaskRollup[] = [];
	for (const [itemId, list] of byItem) {
		const sorted = [...list].sort((a, b) => a.queuedAt - b.queuedAt || a.runId - b.runId);
		rollups.push(rollupItem(itemId, sorted));
	}
	return rollups;
}

function sumRunMetrics(runs: readonly ModelRunSignal[]) {
	const totals = {
		totalTokens: 0,
		hasTokens: false,
		totalEstQuotaPct: 0,
		hasEstQuotaPct: false,
		totalCostUsd: 0,
		hasCostUsd: false,
		activeMs: 0,
		waitingMs: 0
	};
	for (const r of runs) {
		if (r.tokens.source !== 'none') {
			totals.totalTokens += r.tokens.total;
			totals.hasTokens = true;
		}
		if (r.estQuotaPct !== null) {
			totals.totalEstQuotaPct += r.estQuotaPct;
			totals.hasEstQuotaPct = true;
		}
		if (r.costUsd !== null) {
			totals.totalCostUsd += r.costUsd;
			totals.hasCostUsd = true;
		}
		totals.activeMs += r.activeMs ?? 0;
		totals.waitingMs += r.waitingMs ?? 0;
	}
	return totals;
}

function rollupItem(itemId: string, runs: readonly ModelRunSignal[]): TaskRollup {
	const first = runs[0];
	const latest = runs[runs.length - 1];
	const doneRun = [...runs].reverse().find((r) => r.outcome === 'done');
	const owner = [...runs].reverse().find((r) => r.abArm) ?? first;
	const metrics = sumRunMetrics(runs);
	const timeToDoneMs =
		doneRun?.endedAt != null ? Math.max(0, doneRun.endedAt - first.queuedAt) : null;
	const waitingMs =
		timeToDoneMs !== null
			? Math.max(metrics.waitingMs, timeToDoneMs - metrics.activeMs)
			: metrics.waitingMs;
	const firstTryRun = doneRun ?? latest;
	const firstTryPass =
		firstTryRun.firstTryPass !== null ? firstTryRun.firstTryPass && runs.length === 1 : null;

	return {
		itemId,
		arm: owner.abArm ?? owner.modelKey,
		model: owner.model,
		effort: owner.effort,
		taskKind: first.taskKind,
		runs: runs.length,
		done: Boolean(doneRun),
		finished: runs.every((r) => r.state === 'finished') || Boolean(doneRun),
		firstTryPass,
		...metrics,
		waitingMs,
		timeToDoneMs
	};
}

function summarizeGroup(
	tasks: readonly TaskRollup[],
	taskKind: ScorecardTaskKind | 'all'
): ModelScorecardRow {
	const sample = tasks[0];
	const runs = tasks.reduce((sum, t) => sum + t.runs, 0);
	const finished = tasks.filter((t) => t.finished);
	const done = tasks.filter((t) => t.done);
	const checked = done.filter((t) => t.firstTryPass !== null);
	const firstTryPassed = checked.filter((t) => t.firstTryPass === true);
	const modelSuffix = sample.effort ? `${sample.model}:${sample.effort}` : sample.model;
	const label = sample.arm === modelSuffix ? sample.arm : `${sample.arm} (${modelSuffix})`;

	return {
		arm: sample.arm,
		model: sample.model,
		effort: sample.effort,
		label,
		taskKind,
		runs,
		tasks: tasks.length,
		doneTasks: done.length,
		donePct: finished.length ? Math.round((done.length / finished.length) * 100) : null,
		firstTryPct: checked.length ? Math.round((firstTryPassed.length / checked.length) * 100) : null,
		medianTimeToDoneMs: median(
			done.flatMap((t) => (t.timeToDoneMs !== null ? [t.timeToDoneMs] : []))
		),
		medianActiveMs: median(done.map((t) => t.activeMs)),
		medianWaitingMs: median(done.map((t) => t.waitingMs)),
		medianTokensPerDoneTask: median(done.filter((t) => t.hasTokens).map((t) => t.totalTokens)),
		estWeeklyPctPerDoneTask: median(
			done.filter((t) => t.hasEstQuotaPct).map((t) => t.totalEstQuotaPct)
		),
		medianCostUsdPerDoneTask: median(done.filter((t) => t.hasCostUsd).map((t) => t.totalCostUsd)),
		confidence: confidenceFor(done.length, runs)
	};
}

/** Aggregate per-run signals into a task-attributed model scorecard. */
export function buildModelScorecard(
	signals: readonly ModelRunSignal[],
	quotaFit: QuotaWeightFit,
	options: BuildScorecardOptions = {}
): ModelScorecard {
	const byKind = Boolean(options.byKind);
	const rollups = groupByItem(signals);
	const buckets = new Map<string, TaskRollup[]>();

	for (const task of rollups) {
		const key = byKind ? `${task.arm}|${task.taskKind}` : task.arm;
		const list = buckets.get(key) ?? [];
		list.push(task);
		buckets.set(key, list);
	}

	const rows = [...buckets.values()]
		.map((tasks) => summarizeGroup(tasks, byKind ? tasks[0].taskKind : 'all'))
		.sort((a, b) => b.runs - a.runs || a.arm.localeCompare(b.arm));

	const limitations = [...quotaFit.limitations];
	if (rows.some((r) => r.confidence === 'low')) {
		limitations.push(
			'One or more arms have low sample size (<5 done tasks); treat comparisons as directional.'
		);
	}
	if (signals.some((s) => s.tokens.source === 'none')) {
		limitations.push('Some runs have no recorded token counts yet (mid-run or unlogged sessions).');
	}

	return {
		generatedAt: new Date(options.now ?? Date.now()).toISOString(),
		mock: Boolean(options.mock),
		groupedByKind: byKind,
		rows,
		quotaFit,
		dataSources: [...(options.dataSources ?? ['tracker runs'])],
		limitations
	};
}
