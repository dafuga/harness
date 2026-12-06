// @harness-uid u_kw7hf3onif
import { brokeUser, changeReport, changeWords, compatStop } from './buildChangeCheck';
import { isInfraFailure, maxInfraRetries } from './buildInfraRetry';
import { storedRowsBlock } from './buildGateScope';
import { lostChild, relaunched } from './buildLaunchRetry';
import { frameOwnRows } from './buildOwnRows';
import { unshownNote } from './buildPartUses';
import { turnsLeft, turnsTaken } from './buildRetry';
import type { JudgedBuildRows } from './buildPartUses.types';
import { buildTaskInput } from './buildTaskInput';
import type { BuildCause, BuildPart, TaskBuildStageName, WorkerOutcome } from './buildTask.types';
import type { TaskBuildRow, TaskRun } from './buildTaskRun.types';
import { examplesByPath } from './change-check/exampleSources';

/** A failed row. A child the runtime lost is the build's own trouble, never the part's contract. */
export function failure(
	stage: TaskBuildStageName,
	actor: string,
	error: unknown,
	tries = 1
): TaskBuildRow {
	const said = error instanceof Error ? error.message : String(error);
	const row = { stage, actor, result: 'fail' as const, costUsd: 0 };
	if (!lostChild(error))
		return { ...row, detail: said, cause: stage === 'contracts' ? 'contract' : 'code' };
	const times = tries > 1 ? `, ${tries} times` : '';
	return { ...row, detail: `the runtime lost a child command${times}: ${said}`, cause: 'spawn' };
}

/** A lost add may have run all the same: the queue then refuses its id, and the task is there. */
const queuedBefore = (error: unknown) =>
	error instanceof Error && error.message.startsWith('Task id already exists');

const maxRerunIds = 20;

/** Advance an immutable queue id (`build-item-part` -> `build-item-part-r2` -> `-r3`) on rerun. */
export function nextRerunId(current: string): string {
	const match = /^(.*)-r(\d+)$/.exec(current);
	const base = match ? match[1] : current;
	const next = match ? Number(match[2]) + 1 : 2;
	return `${base}-r${next}`;
}

/** Run a queue-add action, advancing an immutable id with `-rN` when an earlier build already used it. */
export async function withRerunId(
	act: () => Promise<void>,
	takenPrefix: string,
	advance: () => void
): Promise<void> {
	for (let rerun = 0; ; rerun++) {
		try {
			await act();
			return;
		} catch (error) {
			const taken = error instanceof Error && error.message.startsWith(takenPrefix);
			if (!taken || rerun >= maxRerunIds) throw error;
			advance();
		}
	}
}

/** Queue the part's module task; its source is the build branch with every earlier wave landed. */
export async function contracts(run: TaskRun, part: BuildPart) {
	const { build, plan, ports } = run;
	const started = ports.now();
	let unshown = '';
	let tries = 0;
	try {
		if (part.refusal) throw new Error(part.refusal);
		const used = build.parts.filter((child) => part.uses.includes(child.name));
		const targets = used.map((child) => child.target);
		const landed = await examplesByPath(targets, ports.source);
		const rows = build.judge && (await fixedRows(run, build.judge.rows, part));
		const judged = { rows, judge: build.judge };
		const addPart = () => {
			const input = buildTaskInput(plan, build, part, { module: part.module!, landed, ...judged });
			return relaunched(() => (tries++, ports.add(input)), queuedBefore);
		};
		await withRerunId(addPart, 'Task id already exists', () => {
			part.task = nextRerunId(part.task);
		});
		unshown = unshownNote(rows?.unshown);
	} catch (error) {
		return run.record(part, failure('contracts', 'harness task add', error, tries), started);
	}
	const task = `task ${part.task} for ${part.module} at ${part.registered ?? 'its registered unit'}`;
	const detail = unshown ? `${task}; ${unshown}` : task;
	const row = { stage: 'contracts' as const, actor: 'harness task add', detail, costUsd: 0 };
	return run.record(part, { ...row, result: 'pass' }, started);
}

/**
 * The part's rows as the build fixed them; a judged build never queues a part without them, nor
 * any part of rows fixed with a look that was not read: no worker is paid for a plan defect.
 * A build of selected parts weighs them and the parts they use, as the contract stage did.
 */
async function fixedRows(run: TaskRun, file: string, part: BuildPart) {
	const text = await run.ports.source(file);
	const fixed = text === undefined ? undefined : (JSON.parse(text) as JudgedBuildRows);
	const block = fixed && storedRowsBlock(fixed, run.plan, run.build.selected);
	if (block) throw new Error(block);
	const rows = fixed?.parts.find((row) => row.part === part.name);
	if (!rows) throw new Error(`The fixed rows in ${file} name no part "${part.name}".`);
	return frameOwnRows(run, part, fixed!, rows);
}

/** Code and tester for one part. Each attempt reserves its spend before the worker is called. */
export async function codePart(run: TaskRun, part: BuildPart) {
	if (run.stopped) return false;
	// One Haiku retry a part, kept over every continue; a part that spent it waits for its tool-fix item.
	while (turnsLeft(part)) {
		const outcome = await attemptPart(run, part);
		if (outcome !== 'retry') return outcome;
	}
	return false;
}

async function attemptPart(run: TaskRun, part: BuildPart) {
	for (let infra = 0; infra <= maxInfraRetries; infra++) {
		if (run.stopped || !turnsLeft(part)) return false;
		if (!(await run.budget.reserve())) return refuse(run, part);
		try {
			const result = await code(run, part);
			if (result !== 'infra-retry') return result;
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

/** A worker's turn failed before; the script's judgement of an existing part was no turn. */
const noTurn = new Set<string | undefined>(['budget', 'differs']);
const attempted = (part: BuildPart) =>
	part.stages.some(
		(row) => row.result === 'fail' && row.stage !== 'contracts' && !noTurn.has(row.cause)
	);

/** Start the worker. A verdict an earlier build of the plan run left is dropped first. */
async function work({ build, ports }: TaskRun, part: BuildPart) {
	if (attempted(part)) await ports.retry(part.task);
	if (build.judge) await ports.forget(build.judge, part);
	return ports.work(build.worker, part.module!, [part.test], turnsLeft(part));
}

/** One worker run: true when the tester passed, 'retry' when only the tester failed. */
async function code(run: TaskRun, part: BuildPart) {
	const { build, ports } = run;
	const started = ports.now();
	let outcome;
	try {
		outcome = await work(run, part);
	} catch (error) {
		return run.record(part, failure('code', build.codeModel, error), started);
	}
	part.checkpoint = outcome.checkpoint;
	const change = await changeReport(run, part);
	const row = codeRow(build.codeModel, outcome);
	const wrote = await run.record(part, row, started);
	if (row.cause === 'auth') {
		run.stopped = true;
		return false;
	}
	if (row.cause === 'infra') return 'infra-retry' as const;
	// With the retry spent, the contract or the test is the suspect, no longer the code.
	const cause: BuildCause = turnsLeft(part) ? 'code' : 'contract';
	const ok = wrote && outcome.checkPassed;
	// A worker that cannot resume ends its turn failed on a failed check: compat is read either way.
	if (!ok && brokeUser(change)) return compatStop(run, part, change);
	if (!wrote) {
		await failedVerdict(run, part, cause, change);
		return false;
	}
	return finishTested(run, part, { ok, cause, change });
}

async function finishTested(
	run: TaskRun,
	part: BuildPart,
	{
		ok,
		cause,
		change
	}: { ok: boolean; cause: BuildCause; change: Awaited<ReturnType<typeof changeReport>> }
) {
	const tested = { stage: 'tester' as const, ...(await testerWords(run, part, ok)), costUsd: 0 };
	if (ok) return run.record(part, { ...tested, result: 'pass' }, run.ports.now());
	tested.detail += changeWords(change);
	await run.record(part, { ...tested, result: 'fail', cause }, run.ports.now());
	return cause === 'code' ? ('retry' as const) : false;
}

/** When a worker fails after running the shared tester, keep its last verdict in the receipt. */
async function failedVerdict(
	run: TaskRun,
	part: BuildPart,
	cause: BuildCause,
	change: Awaited<ReturnType<typeof changeReport>>
) {
	if (!run.build.judge) return;
	const said = await run.ports.verdict(run.build.judge, part).catch(() => undefined);
	if (!said) return;
	const detail = `judge ${run.build.judge.hash}: ${said}${changeWords(change)}`;
	const row = { stage: 'tester' as const, actor: 'harness part tester', result: 'fail' as const };
	await run.record(part, { ...row, detail, costUsd: 0, cause }, run.ports.now());
}

/** Who judged the part and what they said: the shared tester when the build fixed rows. */
async function testerWords({ build, ports }: TaskRun, part: BuildPart, ok: boolean) {
	const own = `${part.test} ${ok ? 'passed' : 'did not pass'}`;
	if (!build.judge) return { actor: 'harness task check', detail: own };
	const said = await ports.verdict(build.judge, part).catch(() => undefined);
	const none = ok ? own : `no verdict: ${part.test} did not pass or the tester did not run`;
	return {
		actor: 'harness part tester',
		detail: `judge ${build.judge.hash}: ${said ?? none}`
	};
}

const authRx = /not logged in|authentication|oauth token|please run \/login|invalid api key/i;
const authError = (text: string | undefined) => Boolean(text && authRx.test(text));

function codeRow(model: string, outcome: WorkerOutcome): TaskBuildRow {
	const wrote = outcome.status === 'review' && !outcome.error;
	const detail = wrote
		? `worker committed ${outcome.checkpoint ?? '(no checkpoint)'}`
		: `worker ${outcome.status}: ${outcome.error ?? 'no result'}`;
	const queued =
		outcome.queuedMinutes !== undefined ? { queuedMinutes: outcome.queuedMinutes } : {};
	const row = { stage: 'code' as const, actor: outcome.model ?? model, detail, ...queued };
	const cause = wrote ? undefined : failCause(outcome);
	const spent = { costUsd: outcome.costUsd, turns: turnsTaken(outcome, cause) };
	if (wrote) return { ...row, ...spent, result: 'pass' };
	return { ...row, ...spent, result: 'fail', cause };
}

function failCause(outcome: WorkerOutcome): BuildCause {
	if (outcome.costUsd === 0 && authError(outcome.error)) return 'auth';
	return isInfraFailure(outcome.error) ? 'infra' : 'code';
}
