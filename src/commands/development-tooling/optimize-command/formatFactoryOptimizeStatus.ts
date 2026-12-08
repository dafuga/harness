// @harness-uid u_a7n26bkvjd
import type { FactoryOptimizeReport, FactoryOptimizeRow } from './factoryOptimizeStatus.types';

const HEADERS = [
	'Step',
	'Kind',
	'Model',
	'Runs',
	'Pass',
	'Avg cost',
	'Avg time',
	'Status',
	'Reason'
];

/** The `harness optimize factory` table and its one-line total. */
export function formatFactoryOptimizeStatus(report: FactoryOptimizeReport): string {
	const rows = report.rows.map(cells);
	const widths = HEADERS.map((header, index) =>
		Math.max(header.length, ...rows.map((row) => row[index].length))
	);
	const line = (row: string[]) =>
		row
			.map((cell, index) => cell.padEnd(widths[index]))
			.join('  ')
			.trimEnd();
	return [
		`Factory ${report.factory}: ${report.runs} recorded runs, ${report.tried} optimizations tried.`,
		'',
		line(HEADERS),
		...rows.map(line),
		'',
		total(report)
	].join('\n');
}

function cells(row: FactoryOptimizeRow): string[] {
	const { metrics } = row;
	const measured = metrics.runs > 0;
	return [
		row.stepId,
		row.kind,
		row.model ? `${row.model} ${row.effort}` : '-',
		String(metrics.runs),
		measured ? `${Math.round(metrics.passRate * 100)}%` : '-',
		measured ? `$${metrics.avgCostUsd.toFixed(4)}` : '-',
		measured ? `${(metrics.avgDurationMs / 1000).toFixed(1)}s` : '-',
		row.status,
		row.reason
	];
}

function total(report: FactoryOptimizeReport): string {
	const count = report.needsOptimization;
	if (count === 0) return `No steps need optimization (${report.rows.length} steps).`;
	return `${count} of ${report.rows.length} steps need optimization: run harness optimize factory ${report.factory} --pass`;
}
