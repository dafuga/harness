import type { ModelScorecard, ModelScorecardRow } from './modelScorecard.types';

function formatPct(value: number | null): string {
	return value === null ? '—' : `${value}%`;
}

function formatDuration(ms: number | null): string {
	if (ms === null) return '—';
	const totalMinutes = Math.round(ms / 60_000);
	if (totalMinutes < 60) return `${totalMinutes}m`;
	const hours = Math.floor(totalMinutes / 60);
	const mins = totalMinutes % 60;
	return mins ? `${hours}h${mins}m` : `${hours}h`;
}

function formatTimeCell(row: ModelScorecardRow): string {
	if (row.medianTimeToDoneMs === null) return '—';
	return `${formatDuration(row.medianTimeToDoneMs)} (act ${formatDuration(row.medianActiveMs)} / wait ${formatDuration(row.medianWaitingMs)})`;
}

function formatTokens(tokens: number | null): string {
	if (tokens === null) return '—';
	if (tokens >= 1_000_000) return `${(tokens / 1_000_000).toFixed(2)}M`;
	if (tokens >= 1_000) return `${Math.round(tokens / 1_000)}k`;
	return String(Math.round(tokens));
}

function formatCostCell(row: ModelScorecardRow): string {
	const parts: string[] = [];
	if (row.medianTokensPerDoneTask !== null) {
		parts.push(`${formatTokens(row.medianTokensPerDoneTask)} tok`);
	}
	if (row.estWeeklyPctPerDoneTask !== null) {
		parts.push(`~${row.estWeeklyPctPerDoneTask.toFixed(2)}% wk`);
	}
	if (row.medianCostUsdPerDoneTask !== null) {
		parts.push(`$${row.medianCostUsdPerDoneTask.toFixed(2)}`);
	}
	return parts.length ? parts.join(' / ') : '—';
}

function padRow(cells: readonly string[], widths: readonly number[]): string {
	return cells.map((cell, i) => cell.padEnd(widths[i])).join(' | ');
}

/** Format a ModelScorecard as a readable CLI table with sources and honest limitations. */
export function formatModelScorecardTable(scorecard: ModelScorecard): string {
	const header = scorecard.groupedByKind
		? [
				'arm/model',
				'kind',
				'runs',
				'done%',
				'first-try%',
				'median time to done',
				'cost per done task',
				'confidence'
			]
		: [
				'arm/model',
				'runs',
				'done%',
				'first-try%',
				'median time to done',
				'cost per done task',
				'confidence'
			];

	const body = scorecard.rows.map((row) => {
		const base = [
			row.label,
			...(scorecard.groupedByKind ? [row.taskKind] : []),
			`${row.runs} (${row.doneTasks}/${row.tasks})`,
			formatPct(row.donePct),
			formatPct(row.firstTryPct),
			formatTimeCell(row),
			formatCostCell(row),
			row.confidence
		];
		return base;
	});

	const allRows = [header, ...body];
	const widths = header.map((_, i) => Math.max(...allRows.map((r) => r[i].length)));
	const sep = widths.map((w) => '-'.repeat(w)).join('-+-');

	const lines: string[] = [];
	if (scorecard.mock)
		lines.push('[MOCK] Deterministic mock scorecard (zero provider/tracker calls)');
	lines.push(padRow(header, widths));
	lines.push(sep);
	for (const row of body) lines.push(padRow(row, widths));
	if (!body.length) lines.push('(no runs recorded)');
	lines.push('');
	lines.push(`Sources: ${scorecard.dataSources.join(', ')}`);
	if (scorecard.limitations.length) {
		lines.push('Limitations:');
		for (const item of scorecard.limitations) lines.push(`- ${item}`);
	}
	return lines.join('\n');
}
