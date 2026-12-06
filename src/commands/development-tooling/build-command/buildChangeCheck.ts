// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import type { ChangeVerdict } from './buildChange.types';
import type { BuildPart, TaskBuild } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';

/** The file an edit task's check runs, in the task's working folder at the worker's files. */
export const changeCheckEntry =
	'src/commands/development-tooling/build-command/change-check/changeCheckEntry.ts';

const fallbackOut = '.cache/harness/build-change';
const list = (flag: string, files: string[]) => (files.length ? [flag, files.join(',')] : []);

/** A layout or leaf part extended for one more page needs `--shared --page <Page>`; a shared component needs `--shared`. */
const pageFlags = (part: BuildPart) => {
	if (part.extended) return ['--shared', '--page', part.extended];
	return part.kind === 'component' ? ['--shared'] : [];
};

/** Where the change check leaves its report on a part, outside every task folder. */
export const changeReportFile = (build: Pick<TaskBuild, 'changeOut'>, component: string) =>
	join(build.changeOut ?? fallbackOut, `${component}.change.json`);

/**
 * Pure: the check of an edit task. It proves the existing tests are byte-unchanged, runs them,
 * the new test and every user's tests, and then the shared tester (`then`) when rows are fixed.
 * A shared layout part extended for a page is a shared unit, checked for that page (`--page`).
 * Lists travel as one argument each: the task queue takes at most 32.
 */
export function changeCheckArgv(build: TaskBuild, part: BuildPart, then?: string[]) {
	const tests = part.tests ?? { existing: [], users: [], added: [] };
	// An extended shared part may have been fetched after build.base; registered holds its tree.
	const base = part.extended ? (part.registered ?? build.base ?? 'HEAD') : (build.base ?? 'HEAD');
	return [
		...['bun', 'run', changeCheckEntry, '--base', base],
		...['--target', part.target, '--added', part.test],
		...list('--existing', tests.existing),
		...list('--users', tests.users),
		...['--report', changeReportFile(build, part.component)],
		...pageFlags(part),
		...(then ? ['--then', JSON.stringify(then)] : [])
	];
}

/** After a worker's turn: what the change check found, kept on the part for the receipt. */
export async function changeReport(run: TaskRun, part: BuildPart) {
	if (part.action !== 'edit' || !part.tests || !run.ports.change) return undefined;
	const verdict = await run.ports.change(run.build, part).catch(() => undefined);
	if (verdict) part.tests.results = verdict.ran;
	return verdict;
}

/** The edit broke a user of the shared unit, by its props or by a user's test. */
export const brokeUser = (verdict?: ChangeVerdict): verdict is ChangeVerdict =>
	verdict?.cause === 'compat';

/** What the change check said, for the tester row of an edit that failed another way. */
export const changeWords = (verdict?: ChangeVerdict) =>
	verdict ? `; change check: ${verdict.detail}` : '';

/** What a shared edit that breaks a user says: the plan must name a variant. */
export const compatWords = (run: TaskRun, part: BuildPart, verdict: ChangeVerdict) =>
	`compat: ${verdict.detail}. The shared ${part.component} cannot change this way while its users stay as they are: plan a new variant (harness plan page ${run.plan.name}).`;

/**
 * A shared edit that breaks a user is not retried and no user is edited: the part fails with
 * cause compat, the build stops after this wave and the plan must name a variant.
 */
export function compatStop(run: TaskRun, part: BuildPart, verdict: ChangeVerdict) {
	run.stopped = true;
	const detail = compatWords(run, part, verdict);
	const row = { stage: 'tester' as const, actor: 'harness change check', detail, costUsd: 0 };
	return run.record(part, { ...row, result: 'fail', cause: 'compat' }, run.ports.now());
}
