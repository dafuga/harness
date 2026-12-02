// @harness-uid u_kw7hf3onif
import { buildTaskInput } from './buildTaskInput';
import type {
	BuildCause,
	BuildPart,
	PublishedPlan,
	TaskBuildPorts,
	TaskBuildStage,
	TaskBuildStageName,
	WorkerOutcome
} from './buildTask.types';
import type { LiveReceipt } from './liveReceipt.types';

export { newTaskBuild } from './buildTaskOrder';

type Save = (receipt: LiveReceipt) => Promise<void>;
type Row = Omit<TaskBuildStage, 'minutes'>;
type RecordRow = (part: BuildPart, row: Row, started: number) => Promise<boolean>;
interface Run {
	save: Save;
	receipt: LiveReceipt;
	plan: PublishedPlan;
	ports: TaskBuildPorts;
	record: RecordRow;
}

/** Bottom-up build: each planned part gets contracts → code → tester as its own module task. */
export async function runTaskBuild(
	receipt: LiveReceipt,
	plan: PublishedPlan,
	ports: TaskBuildPorts,
	save: Save
) {
	const record: RecordRow = async (part, row, started) => {
		part.stages.push({ ...row, minutes: (ports.now() - started) / 60_000 });
		receipt.costUsd += row.costUsd;
		if (row.result === 'fail') receipt.status = 'build-blocked';
		await save(receipt);
		return row.result === 'pass';
	};
	const run = { receipt, plan, ports, record, save };
	for (const part of receipt.taskBuild!.parts) {
		if (part.reused) continue;
		if (!passed(part, 'tester') && !(await buildPart(run, part))) return receipt;
		await land(run, part);
	}
	receipt.status = 'built';
	await save(receipt);
	return receipt;
}

/** A passed part's checkpoint joins the build branch before any part that composes it is built. */
async function land(run: Run, part: BuildPart) {
	if (part.landed || !part.checkpoint) return;
	await run.ports.land(part.checkpoint);
	part.landed = true;
	await run.save(run.receipt);
}

const passed = (part: BuildPart, stage: TaskBuildStageName) =>
	part.stages.some((row) => row.stage === stage && row.result === 'pass');

async function buildPart(run: Run, part: BuildPart) {
	const { receipt, ports } = run;
	if (receipt.costUsd >= receipt.budgetUsd) {
		const detail = `USD ${receipt.costUsd.toFixed(3)} of ${receipt.budgetUsd} spent; stopped before ${part.component}`;
		const row = { stage: 'code' as const, actor: 'budget', result: 'fail' as const, detail };
		return run.record(part, { ...row, costUsd: 0, cause: 'budget' }, ports.now());
	}
	if (!passed(part, 'contracts') && !(await contracts(run, part))) return false;
	// Haiku gets one automatic retry per run; a second failed tester points at the contract or test.
	for (let attempt = 1; attempt <= 2; attempt++) {
		if (part.stages.some((row) => row.result === 'fail' && row.stage !== 'contracts'))
			await ports.retry(part.task);
		const result = await code(run, part, attempt === 2 ? 'contract' : 'code');
		if (result !== 'retry') return result;
	}
	return false;
}

async function contracts(run: Run, part: BuildPart) {
	const { receipt, plan, ports } = run;
	const build = receipt.taskBuild!;
	const started = ports.now();
	receipt.status = 'registering-target';
	try {
		if (!build.featureAdded) {
			const tldr = `Build ${plan.name} bottom-up from its published plan.`;
			await ports.feature({ id: build.feature, goal: receipt.goal, tldr });
			build.featureAdded = true;
		}
		const target = await ports.registerTarget(part.target, part.component);
		part.module = target.module;
		part.registered = target.commit;
		await ports.add(buildTaskInput(plan, build, part, target.module));
	} catch (error) {
		return run.record(part, failure('contracts', 'harness task add', error), started);
	}
	receipt.status = 'queued-task';
	const detail = `task ${part.task} for ${part.module} at ${part.registered}`;
	const row = { stage: 'contracts' as const, actor: 'harness task add', detail, costUsd: 0 };
	return run.record(part, { ...row, result: 'pass' }, started);
}

/** One worker turn: true when the tester passed, 'retry' when only the tester failed. */
async function code(run: Run, part: BuildPart, cause: BuildCause) {
	const { receipt, ports } = run;
	const started = ports.now();
	let outcome;
	try {
		outcome = await ports.work(receipt.taskBuild!.worker, part.module!, [part.test]);
	} catch (error) {
		return run.record(part, failure('code', receipt.taskBuild!.codeModel, error), started);
	}
	part.checkpoint = outcome.checkpoint;
	if (!(await run.record(part, codeRow(receipt.taskBuild!.codeModel, outcome), started)))
		return false;
	const ok = outcome.checkPassed;
	const detail = `${part.test} ${ok ? 'passed' : 'did not pass'}`;
	const row = { stage: 'tester' as const, actor: 'harness task check', detail, costUsd: 0 };
	if (ok) return run.record(part, { ...row, result: 'pass' }, ports.now());
	await run.record(part, { ...row, result: 'fail', cause }, ports.now());
	return cause === 'code' ? ('retry' as const) : false;
}

function codeRow(model: string, outcome: WorkerOutcome): Row {
	const wrote = outcome.status === 'review' && !outcome.error;
	const detail = wrote
		? `worker committed ${outcome.checkpoint ?? '(no checkpoint)'}`
		: `worker ${outcome.status}: ${outcome.error ?? 'no result'}`;
	const row = { stage: 'code' as const, actor: outcome.model ?? model, detail };
	return wrote
		? { ...row, result: 'pass', costUsd: outcome.costUsd }
		: { ...row, result: 'fail', costUsd: outcome.costUsd, cause: 'code' };
}

function failure(stage: TaskBuildStageName, actor: string, error: unknown): Row {
	const detail = error instanceof Error ? error.message : String(error);
	const cause = stage === 'contracts' ? 'contract' : 'code';
	return { stage, actor, result: 'fail', detail, costUsd: 0, cause };
}
