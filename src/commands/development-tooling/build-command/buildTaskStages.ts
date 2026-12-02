// @harness-uid u_kw7hf3onif
import { buildTaskInput } from './buildTaskInput';
import type {
	PublishedPlan,
	TaskBuild,
	TaskBuildPorts,
	TaskBuildStage,
	TaskBuildStageName,
	WorkerOutcome
} from './buildTask.types';
import type { LiveReceipt } from './liveReceipt.types';

type Save = (receipt: LiveReceipt) => Promise<void>;

/** Contracts → code → tester through the Harness task queue; each finished stage is saved. */
export async function runTaskBuild(
	receipt: LiveReceipt,
	plan: PublishedPlan,
	ports: TaskBuildPorts,
	save: Save
) {
	const build = receipt.taskBuild!;
	const done = (stage: TaskBuildStageName) =>
		build.stages.some((row) => row.stage === stage && row.result === 'pass');
	const record = async (row: Omit<TaskBuildStage, 'minutes'>, started: number) => {
		build.stages.push({ ...row, minutes: (ports.now() - started) / 60_000 });
		receipt.costUsd += row.costUsd;
		if (row.result === 'fail') receipt.status = 'build-blocked';
		await save(receipt);
		return row.result === 'pass';
	};
	if (!done('contracts') && !(await contracts(receipt, plan, ports, record))) return receipt;
	// The tester belongs to the worker turn, so a failed tester reruns the code stage.
	if (!done('tester') && !(await code(receipt, ports, record))) return receipt;
	receipt.status = 'built';
	await save(receipt);
	return receipt;
}

type RecordStage = (row: Omit<TaskBuildStage, 'minutes'>, started: number) => Promise<boolean>;

async function contracts(
	receipt: LiveReceipt,
	plan: PublishedPlan,
	ports: TaskBuildPorts,
	record: RecordStage
) {
	const build = receipt.taskBuild!;
	const started = ports.now();
	receipt.status = 'registering-target';
	try {
		const target = await ports.registerTarget(build.target, plan.name);
		build.module = target.module;
		build.registered = target.commit;
		await ports.feature({
			id: build.feature,
			goal: receipt.goal,
			tldr: `Build ${plan.name} from its published plan.`
		});
		await ports.add(buildTaskInput(plan, build, target.module));
	} catch (error) {
		return record(failure('contracts', 'harness task add', error), started);
	}
	receipt.status = 'queued-task';
	const detail = `task ${build.task} for ${build.module} at ${build.registered}`;
	return record(
		{ stage: 'contracts', actor: 'harness task add', result: 'pass', detail, costUsd: 0 },
		started
	);
}

async function code(receipt: LiveReceipt, ports: TaskBuildPorts, record: RecordStage) {
	const build = receipt.taskBuild!;
	const started = ports.now();
	let outcome;
	try {
		outcome = await ports.work(build.worker, build.module!, [build.test]);
	} catch (error) {
		return record(failure('code', build.codeModel, error), started);
	}
	build.checkpoint = outcome.checkpoint;
	if (!(await record(codeRow(build, outcome), started))) return false;
	const passed = outcome.checkPassed;
	return record(
		{
			stage: 'tester',
			actor: 'harness task check',
			result: passed ? 'pass' : 'fail',
			detail: `${build.test} ${passed ? 'passed' : 'did not pass'}`,
			costUsd: 0
		},
		ports.now()
	);
}

function codeRow(build: TaskBuild, outcome: WorkerOutcome): Omit<TaskBuildStage, 'minutes'> {
	const wrote = outcome.status === 'review' && !outcome.error;
	const detail = wrote
		? `worker ${build.worker} committed ${outcome.checkpoint ?? '(no checkpoint)'}`
		: `worker ${outcome.status}: ${outcome.error ?? 'no result'}`;
	const actor = outcome.model ?? build.codeModel;
	return {
		stage: 'code',
		actor,
		result: wrote ? 'pass' : 'fail',
		detail,
		costUsd: outcome.costUsd
	};
}

function failure(stage: TaskBuildStageName, actor: string, error: unknown) {
	const detail = error instanceof Error ? error.message : String(error);
	return { stage, actor, result: 'fail' as const, detail, costUsd: 0 };
}

/** The receipt's task-build record for a new run. */
export function newTaskBuild(
	item: string,
	plan: PublishedPlan,
	target: string,
	coder: Pick<TaskBuild, 'codeModel' | 'intelligence'>
): TaskBuild {
	const slug = plan.name.replace(/([a-z0-9])([A-Z])/g, '$1-$2').toLowerCase();
	const pkg = /^(packages\/[^/]+)\//.exec(target)?.[1];
	return {
		plan: plan.folder,
		target,
		test: `${pkg ? pkg + '/' : ''}test/routes/${slug}.test.ts`,
		...coder,
		feature: `build-${item.toLowerCase()}`,
		task: `build-${item.toLowerCase()}-${slug}`,
		worker: `build-${item.toLowerCase()}`,
		stages: []
	};
}
