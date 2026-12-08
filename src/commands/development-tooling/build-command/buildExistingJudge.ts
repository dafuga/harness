// @harness-uid u_kw7hf3onif
import { execFile } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { checkEnvironment } from './buildCheckEnvironment';
import type { ExistingVerdict } from './buildLayout.types';
import { partJudgeArgv, partStem } from './buildTaskInput';
import { partCheckMs } from './part-tester/partCheckTime';
import { ownRowNotes } from './part-tester/partOwnRows';
import { capturedWords, partReportSummary } from './part-tester/partReport';
import type { PartReport } from './part-tester/partTester.types';
import type { BuildPart, TaskBuild } from './buildTask.types';

const run = promisify(execFile);
const told = 2000;

/** Every failed check of a report, as what was expected and what was seen: the differences. */
const differences = (report: PartReport) =>
	report.failures
		.map((row) => `${row.row} [${row.check}] expected: ${row.expected}; seen: ${row.seen}`)
		.join(' | ')
		.slice(0, told);

/**
 * Judge an existing component as it is: the shared tester runs in the build's own tree, with
 * the arguments a part task's check has but without a test of the part's own, for no worker
 * wrote one. A pass gives the tester's one line; a fail every measured difference. A component
 * reused as it is from the shared list also says what it was judged on and what was left.
 */
export async function judgeExistingFile(
	root: string,
	build: TaskBuild,
	part: BuildPart,
	env: Record<string, string | undefined> = process.env
): Promise<ExistingVerdict> {
	const judge = build.judge;
	if (!judge) return { passed: false, detail: 'the build fixed no judge' };
	const [program, ...argv] = partJudgeArgv(build, part, judge);
	// A fail of visual rows goes to the eye reviewer, which signs in by the user name.
	const given = checkEnvironment(env);
	const limits = { cwd: root, env: given, timeout: partCheckMs(part.kind) };
	const ran = await run(program, argv, limits).then(
		() => true,
		() => false
	);
	const file = join(judge.out, `${partStem(part)}.json`);
	const text = await readFile(file, 'utf8').catch(() => undefined);
	if (text === undefined) return { passed: false, detail: 'the shared tester left no verdict' };
	const report = JSON.parse(text) as PartReport;
	const passed = ran && report.verdict === 'pass';
	const said = passed ? partReportSummary(report) : differences(report) + capturedWords(report);
	// A reused component: what it was judged on, and the rows left to the part that composes it.
	return { passed, detail: [said, ...ownRowNotes(report)].join(' | ') };
}
