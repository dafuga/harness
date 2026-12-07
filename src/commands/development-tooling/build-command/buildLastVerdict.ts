// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import { partStem } from './buildTaskInput';
import type { BuildJudge, BuildPart } from './buildTask.types';
import { partReportLines } from './part-tester/partReport';
import type { PartReport } from './part-tester/partTester.types';

/** Where the last failed verdict of a part is kept for the worker of its next round. */
export const lastVerdictFile = (judge: Pick<BuildJudge, 'out'>, part: BuildPart) =>
	join(judge.out, `${partStem(part)}.last.md`);

/** Pure: what the brief says of that file: a round after a failed one starts from it. */
export const lastVerdictRule = (judge: Pick<BuildJudge, 'out'>, part: BuildPart) =>
	`Last round: if the file ${lastVerdictFile(judge, part)} exists, an earlier round of this part did not pass. Read it before you write anything: it lists each row that failed, as what was expected and what was seen, and names a picture of what that round built. Open that picture beside the design crop and fix those rows first.`;

/**
 * Pure: what the next round of a part reads first: each row the last round failed and the picture
 * of what it built. A report that passed, or one with no failed row, leaves nothing to read.
 */
export function lastVerdictText(report: PartReport): string | undefined {
	if (report.verdict === 'pass' || !report.failures.length) return undefined;
	const head = 'The last round of this part did not pass the shared tester. It said:';
	return [head, ...partReportLines(report)].join('\n') + '\n';
}
