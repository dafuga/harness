// @harness-uid u_kw7hf3onif
import { buildTaskInput } from './buildTaskInput';
import type { BuildCause, BuildPart, TaskBuildStageName, WorkerOutcome } from './buildTask.types';
import type { TaskBuildRow, TaskRun } from './buildTaskRun.types';

export function failure(stage: TaskBuildStageName, actor: string, error: unknown): TaskBuildRow {
	const detail = error instanceof Error ? error.message : String(error);
	const cause = stage === 'contracts' ? 'contract' : 'code';
	return { stage, actor, result: 'fail', detail, costUsd: 0, cause };
}

/** Queue the part's module task; its source is the build branch with every earlier wave landed. */
export async function contracts(run: TaskRun, part: BuildPart) {
	const { build, plan, ports } = run;
	const started = ports.now();
	try {
		const used = build.parts.filter((child) => part.uses.includes(child.name));
		const sources = await Promise.all(used.map((child) => ports.source(child.target)));
		const landed = Object.fromEntries(used.map((child, index) => [child.target, sources[index]]));
		await ports.add(buildTaskInput(plan, build, part, { module: part.module!, landed }));
	} catch (error) {
		return run.record(part, failure('contracts', 'harness task add', error), started);
	}
	const detail = `task ${part.task} for ${part.module} at ${part.registered}`;
	const row = { stage: 'contracts' as const, actor: 'harness task add', detail, costUsd: 0 };
	return run.record(part, { ...row, result: 'pass' }, started);
}

/** Code and tester for one part. Each attempt reserves its spend before the worker is called. */
export async function codePart(run: TaskRun, part: BuildPart) {
	// Haiku gets one automatic retry per run; a second failed tester points at the contract or test.
	for (let attempt = 1; attempt <= 2; attempt++) {
		if (!(await run.budget.reserve())) return refuse(run, part);
		try {
			const result = await code(run, part, attempt === 2 ? 'contract' : 'code');
			if (result !== 'retry') return result;
		} finally {
			run.budget.release();
		}
	}
	return false;
}

/** The first part the budget refuses holds the one budget row; the build stops after its wave. */
export function refuse(run: TaskRun, part: BuildPart) {
	if (run.stopped) return false;
	run.stopped = true;
	const { receipt, ports } = run;
	const detail = `USD ${receipt.costUsd.toFixed(3)} of ${receipt.budgetUsd} spent; stopped before ${part.component}`;
	const row = { stage: 'code' as const, actor: 'budget', result: 'fail' as const, detail };
	return run.record(part, { ...row, costUsd: 0, cause: 'budget' }, ports.now());
}

const attempted = (part: BuildPart) =>
	part.stages.some(
		(row) => row.result === 'fail' && row.stage !== 'contracts' && row.cause !== 'budget'
	);

/** One worker turn: true when the tester passed, 'retry' when only the tester failed. */
async function code(run: TaskRun, part: BuildPart, cause: BuildCause) {
	const { build, ports } = run;
	const started = ports.now();
	let outcome;
	try {
		if (attempted(part)) await ports.retry(part.task);
		outcome = await ports.work(build.worker, part.module!, [part.test]);
	} catch (error) {
		return run.record(part, failure('code', build.codeModel, error), started);
	}
	part.checkpoint = outcome.checkpoint;
	if (!(await run.record(part, codeRow(build.codeModel, outcome), started))) return false;
	const ok = outcome.checkPassed;
	const detail = `${part.test} ${ok ? 'passed' : 'did not pass'}`;
	const row = { stage: 'tester' as const, actor: 'harness task check', detail, costUsd: 0 };
	if (ok) return run.record(part, { ...row, result: 'pass' }, ports.now());
	await run.record(part, { ...row, result: 'fail', cause }, ports.now());
	return cause === 'code' ? ('retry' as const) : false;
}

function codeRow(model: string, outcome: WorkerOutcome): TaskBuildRow {
	const wrote = outcome.status === 'review' && !outcome.error;
	const detail = wrote
		? `worker committed ${outcome.checkpoint ?? '(no checkpoint)'}`
		: `worker ${outcome.status}: ${outcome.error ?? 'no result'}`;
	const row = { stage: 'code' as const, actor: outcome.model ?? model, detail };
	return wrote
		? { ...row, result: 'pass', costUsd: outcome.costUsd }
		: { ...row, result: 'fail', costUsd: outcome.costUsd, cause: 'code' };
}
