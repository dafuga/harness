// @harness-uid u_kw7hf3onif
import type { BuildRows } from './buildPartRows.types';
import type { FailureFacts } from './buildFailureSort.types';
import type { BuildPart } from './buildTask.types';
import type { TaskRun } from './buildTaskRun.types';
import type { PartReport } from './part-tester/partTester.types';

/** The different kinds of control the build's fixed rows ask of the part. */
async function controls({ build, ports }: TaskRun, part: BuildPart) {
	if (!build.judge) return [];
	const text = await ports.source(build.judge.rows).catch(() => undefined);
	const rows = text ? (JSON.parse(text) as Partial<BuildRows>) : undefined;
	const mine = rows?.parts?.find((entry) => entry.part === part.name)?.rows ?? [];
	return [
		...new Set(mine.flatMap((row) => (row.kind === 'control' && row.role ? [row.role] : [])))
	];
}

/** The tester's report on the part, read only while its verdict is the part's last row. */
async function lastReport({ build, ports }: TaskRun, part: BuildPart) {
	if (!build.judge || part.stages.at(-1)?.stage !== 'tester') return undefined;
	return ports.kept?.report(build.judge, part).catch(() => undefined);
}

/** What the sorting reads of a failed part; `fresh` is the report of a rejudge just made. */
export async function failureFacts(
	run: TaskRun,
	part: BuildPart,
	fresh?: PartReport
): Promise<FailureFacts> {
	const report = fresh ?? (await lastReport(run, part));
	return {
		kind: part.kind,
		stages: part.stages,
		candidate: Boolean(part.checkpoint),
		controls: await controls(run, part),
		...(report ? { report: { failures: report.failures, eye: report.eyeReview?.verdict } } : {})
	};
}
