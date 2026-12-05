// @harness-uid u_kw7hf3onif
import type { BuildPart } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';

/** How the failed row of an existing component that is not the design's starts. */
export const differsSeen = 'existing component differs from the design';

/** The existing component in words: its file, and the earlier page's layout the plan matched. */
const named = (part: BuildPart) =>
	part.existing?.match ? `${part.target} (the ${part.existing.match} layout)` : part.target;

/**
 * An existing component is first judged as it is: no task is queued and no worker is paid. The
 * build wires it by script, as the file its users import, and the shared tester judges that
 * file against the part's fixed rows and design crop. A component that differs from the design
 * is its own outcome, with the unit and every measured difference; the build then extends it
 * for this page by an additive edit (`settleExisting`). Without a judge it cannot be shown to
 * match, so it does not pass.
 */
export async function judgeExistingPart(run: TaskRun, part: BuildPart): Promise<boolean> {
	const { build, ports } = run;
	const started = ports.now();
	const wired = { way: 'script-wire', step: 'script-wire' } as const;
	const row = { stage: 'tester' as const, actor: 'harness part tester', costUsd: 0, ...wired };
	Object.assign(part, wired);
	if (!build.judge || !ports.judgeExisting) {
		const detail = `${named(part)} is used as it is, but this build has no judge to hold it against its design crop`;
		return run.record(part, { ...row, result: 'fail', detail, cause: 'contract' }, started);
	}
	try {
		const verdict = await ports.judgeExisting(build, part);
		if (verdict.passed) {
			const detail = `existing ${named(part)} matches its design: ${verdict.detail}`;
			return run.record(part, { ...row, result: 'pass', detail }, started);
		}
		const detail = `${differsSeen}: ${named(part)}: ${verdict.detail}`;
		return run.record(part, { ...row, result: 'fail', detail, cause: 'differs' }, started);
	} catch (error) {
		const said = error instanceof Error ? error.message : String(error);
		const detail = `the tester could not judge ${named(part)}: ${said.split('\n')[0]}`;
		return run.record(part, { ...row, result: 'fail', detail, cause: 'spawn' }, started);
	}
}
