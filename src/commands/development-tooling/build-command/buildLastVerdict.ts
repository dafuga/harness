// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import { partStem } from './buildTaskInput';
import type { BuildJudge, BuildPart } from './buildTask.types';
import { partReportLines } from './part-tester/partReport';
import type { PartReport } from './part-tester/partTester.types';

/** The kept verdict's file name in the tester folder, by the stem of the part's files. */
export const lastVerdictName = (stem: string) => `${stem}.last.md`;

/** Where the last failed verdict of a part is kept for the worker of its next round. */
export const lastVerdictFile = (judge: Pick<BuildJudge, 'out'>, part: BuildPart) =>
	join(judge.out, lastVerdictName(partStem(part)));

/**
 * Pure: whether a round of this part ran before in this build or a continue of it: its code row
 * is on the part's receipt. The tester folder is named by the plan run, not by the build, so
 * before a build's first round of a part whatever lies there for it is another build's.
 */
export const roundBefore = (part: Pick<BuildPart, 'stages'>) =>
	part.stages.some((row) => row.stage === 'code' && row.step !== undefined);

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

/**
 * Pure: a kept verdict read back for the sheet: how many checks failed, each failed row as the
 * worker read it, and the picture it names of what that round built.
 */
export function keptVerdictFacts(text: string) {
	const lines = text.split('\n');
	const rows = lines.filter((line) => line.startsWith('- ')).map((line) => line.slice(2));
	const count = /^PART TESTER FAIL: .*\((\d+) failed checks? on \d+ rows\)$/m.exec(text)?.[1];
	const picture = /^picture of what was built[^:]*: (.+)$/m.exec(text)?.[1];
	return { failed: count ? Number(count) : rows.length, rows, picture };
}
