// @harness-uid u_kw7hf3onif
import { eyeReviewLine, eyeSummary, toleratedHead } from './partEyeLines';
import type { SectionsMeasure } from './partSections.types';
import type { PartReport } from './partTester.types';
import { sizesLine } from './partThemes';
import { isUnread } from './partUnread';

const shownRows = 14;
const clip = (line: string) => (line.length > 330 ? line.slice(0, 327) + '...' : line);
const night = ({ theme }: { theme?: string }) => (theme ? ` ${theme}` : '');

/** Pure: where the picture of a failed part is: a worker repairs what it can look at. */
const builtLook = ({ failures, picture }: PartReport) =>
	failures.length && picture?.built
		? [`picture of what was built (open it beside the design crop): ${picture.built}`]
		: [];

/**
 * Pure: the verdict as the worker reads it: each failed row as what was expected and what was
 * seen. A task check hands a retry only the end of its output, so the list is kept short, and
 * the eye review's verdict and reason come last: what a retry is to change, or why the tier-1
 * rows in the notes were tolerated.
 */
export function partReportLines(report: PartReport, file?: string): string[] {
	const failed = report.failures.length;
	const head =
		report.verdict === 'pass'
			? `PART TESTER PASS: ${report.part} (${report.rows} rows)${toleratedHead(report)}`
			: `PART TESTER FAIL: ${report.part} (${failed} failed check${failed === 1 ? '' : 's'} on ${report.rows} rows)`;
	const rows = report.failures
		.slice(0, shownRows)
		.map((row) =>
			clip(
				`- ${row.row} [${row.check} ${row.viewport}${night(row)}] expected: ${row.expected}; seen: ${row.seen}`
			)
		);
	const more =
		failed > shownRows ? [`- and ${failed - shownRows} more${file ? ` in ${file}` : ''}`] : [];
	const fixed =
		'The rows and the tester were fixed before this task started and cannot be changed: change the part.';
	// A look nobody read is the plan's defect: telling the worker to change the part would be untrue.
	const unread =
		"The design's look was not read for this part: no change to the part can make it pass. Stop and report this plan defect; the page must be planned again.";
	const notes = report.notes.map((note) => clip(`note: ${note}`));
	const last = report.failures.some(isUnread) ? unread : fixed;
	const eye = report.eyeReview ? [clip(eyeReviewLine(report.eyeReview))] : [];
	const tail = [...notes, ...eye, ...builtLook(report), ...(failed ? [last] : [])];
	return [head, ...sizesLine(report), ...rows, ...more, ...sectionsLine(report), ...tail];
}

/**
 * Pure: the section-level look beside the other two verdicts, so the three can be compared part
 * by part: the sections that clearly differ, what the tier-1 rows said and what the eye said.
 */
export function sectionsLine(report: PartReport): string[] {
	const { sections, darkSections, failures, tolerated = [], eyeReview } = report;
	if (!sections) return [];
	const rows = [...failures, ...tolerated].filter((row) => row.check !== 'eye').length;
	const differing = ({ scores }: SectionsMeasure) =>
		scores
			.filter((score) => score.flagged)
			.map((score) => `${score.name} ${Math.round(score.score * 100)}%`);
	const [light, dark] = [differing(sections), darkSections ? differing(darkSections) : []];
	const said = light.length ? `differ: ${light.join(', ')}` : 'none differs';
	const night = dark.length ? `; dark differ: ${dark.join(', ')}` : '';
	const eye = eyeReview?.verdict ?? 'not run';
	return [
		clip(
			`sections (${sections.source}, ${sections.scores.length}) ${said}${night} | tier 1 ${rows ? 'fail' : 'pass'} | eye ${eye}`
		)
	];
}

/** Pure: where a judgement handed to another computer was captured; nothing for one made here. */
export function capturedWords(report: Pick<PartReport, 'captured'>): string {
	const { captured } = report;
	if (!captured?.from) return '';
	const mock = captured.mock ? 'MOCK ' : '';
	return ` (${mock}captured on ${captured.computer}, handed over from ${captured.from})`;
}

/** A look that was not read, short enough for one receipt line: which elements, whose defect. */
function unreadSummary(seen: string): string {
	const some = /^[^:]*\)/.exec(seen)?.[0];
	const said = some ?? (seen.length > 200 ? seen.slice(0, 197) + '...' : seen);
	return `${said}; a plan/contract defect the worker cannot fix: re-plan the page`;
}

/**
 * Pure: one line for the build receipt: the rows seen, or the first failure and how many more,
 * then what the eye review said of a tier-1 fail.
 */
export function partReportSummary(report: PartReport): string {
	const first = report.failures[0];
	const eye = eyeSummary(report) + capturedWords(report);
	if (!first) return `${report.rows} rows seen${eye}`;
	const more = report.failures.length > 1 ? ` (+${report.failures.length - 1} more)` : '';
	if (isUnread(first)) return `${unreadSummary(first.seen)}${more}${capturedWords(report)}`;
	const where = first.theme ? `In the ${first.theme} theme: ` : '';
	return `${where}${first.row} expected ${first.expected}; seen ${first.seen}${more}${eye}`;
}
