// @harness-uid u_kw7hf3onif
import type { PartReport } from './partTester.types';

const shownRows = 14;
const clip = (line: string) => (line.length > 330 ? line.slice(0, 327) + '...' : line);

/**
 * Pure: the verdict as the worker reads it: each failed row as what was expected and what was
 * seen. A task check hands a retry only the end of its output, so the list is kept short.
 */
export function partReportLines(report: PartReport, file?: string): string[] {
	const failed = report.failures.length;
	const head =
		report.verdict === 'pass'
			? `PART TESTER PASS: ${report.part} (${report.rows} rows)`
			: `PART TESTER FAIL: ${report.part} (${failed} failed check${failed === 1 ? '' : 's'} on ${report.rows} rows)`;
	const rows = report.failures
		.slice(0, shownRows)
		.map((row) =>
			clip(
				`- ${row.row} [${row.check} ${row.viewport}] expected: ${row.expected}; seen: ${row.seen}`
			)
		);
	const more =
		failed > shownRows ? [`- and ${failed - shownRows} more${file ? ` in ${file}` : ''}`] : [];
	const fixed =
		'The rows and the tester were fixed before this task started and cannot be changed: change the part.';
	const notes = report.notes.map((note) => clip(`note: ${note}`));
	return [head, ...rows, ...more, ...notes, ...(failed ? [fixed] : [])];
}

/** Pure: one line for the build receipt. */
export function partReportSummary(report: PartReport): string {
	const first = report.failures[0];
	if (!first) return `${report.rows} rows seen`;
	const more = report.failures.length > 1 ? ` (+${report.failures.length - 1} more)` : '';
	return `${first.row} expected ${first.expected}; seen ${first.seen}${more}`;
}
