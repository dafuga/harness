// @harness-uid u_kw7hf3onif
import type { PartLookGap } from '../buildPartRows.types';
import type { PartReport } from './partTester.types';

const shownRows = 14;
const shownIds = 6;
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

/** Pure: the note of a part whose design elements moved: how many are not judged, and why. */
export function lookGapNote({ ids, crop, why }: PartLookGap): string {
	const more = ids.length > shownIds ? `, and ${ids.length - shownIds} more` : '';
	const own = crop
		? '; its own crop is one of them, so the icons, colours, boxes and struck texts of the crop were not read'
		: '';
	return `look not judged on ${ids.length} of this part's design elements (${ids.slice(0, shownIds).join(', ')}${more}): ${why}${own}`;
}

/** What the report says of a look it did not judge, short enough for one receipt line. */
function unjudged(report: PartReport): string {
	const note = report.notes.find((line) => line.startsWith('look not judged'));
	if (!note) return '';
	const some = /^look not judged on [^:]*\)/.exec(note)?.[0];
	return `; ${some ?? (note.length > 200 ? note.slice(0, 197) + '...' : note)}`;
}

/** Pure: one line for the build receipt: the rows seen or the first failure, and what was not judged. */
export function partReportSummary(report: PartReport): string {
	const first = report.failures[0];
	if (!first) return `${report.rows} rows seen${unjudged(report)}`;
	const more = report.failures.length > 1 ? ` (+${report.failures.length - 1} more)` : '';
	return `${first.row} expected ${first.expected}; seen ${first.seen}${more}${unjudged(report)}`;
}
