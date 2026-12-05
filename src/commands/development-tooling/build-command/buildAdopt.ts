// @harness-uid u_kw7hf3onif
import { ExpectedCliError } from '../../../core/errors';
import type { AdoptRequest, AdoptResult, AdoptRun } from './buildAdopt.types';
import { requiredUses } from './buildPartUses';
import { taskCheck } from './buildTaskInput';
import { built } from './buildTaskWaves';
import type { BuildJudge, BuildPart, TaskBuild, TaskBuildStage } from './buildTask.types';
import { buildEyeModel } from './part-tester/partEyeModel';
import { partReportSummary } from './part-tester/partReport';
import type { PartReport } from './part-tester/partTester.types';

const actor = 'harness build adopt';
const told = 2000;
const quoted = (name: string) => JSON.stringify(name);

/** The failed part and the candidate the receipt keeps for it; refused when there is none to adopt. */
function keptPart(build: TaskBuild, request: AdoptRequest) {
	const part = build.parts.find((row) => row.name === request.part);
	if (!part)
		throw new ExpectedCliError(
			`The build has no part ${quoted(request.part)}. Its parts are: ${build.parts.map((row) => quoted(row.name)).join(', ')}.`
		);
	if (built(part))
		throw new ExpectedCliError(`${quoted(part.name)} already passed: there is nothing to adopt.`);
	const checkpoint = part.checkpoint;
	if (!checkpoint)
		throw new ExpectedCliError(
			`${quoted(part.name)} kept no candidate: no worker turn left a checkpoint. Build it with harness build continue.`
		);
	const asked = request.checkpoint;
	if (asked && !(asked.length >= 7 && checkpoint.startsWith(asked)))
		throw new ExpectedCliError(
			`The receipt keeps checkpoint ${checkpoint} for ${quoted(part.name)}, not ${asked}.`
		);
	return { part, checkpoint };
}

/** The reviewer of the check: the one asked for, else the build's, else the default. */
function reviewer(asked?: string) {
	try {
		return buildEyeModel(asked);
	} catch (error) {
		throw new ExpectedCliError(`--eye-model: ${error instanceof Error ? error.message : error}.`);
	}
}

/** The part as its task asked for it: without the children the design does not draw here. */
async function askedPart(
	{ ports }: AdoptRun,
	build: TaskBuild,
	part: BuildPart,
	judge: BuildJudge
) {
	const text = await ports.source(judge.rows);
	const fixed = text
		? (JSON.parse(text) as { parts?: { part: string; unshown?: string[] }[] })
		: {};
	const unshown = fixed.parts?.find((row) => row.part === part.name)?.unshown;
	const asked = { ...part, uses: requiredUses(part.uses, unshown) };
	const missing = build.parts.filter((row) => asked.uses.includes(row.name) && !built(row));
	if (missing.length)
		throw new ExpectedCliError(
			`${quoted(part.name)} composes ${missing.map((row) => quoted(row.name)).join(', ')}, not built yet. Adopt or build what it composes first.`
		);
	return asked;
}

/** Everything that can refuse an adoption, before the tree is touched; then the judge of this tree. */
async function ready(run: AdoptRun, build: TaskBuild, request: AdoptRequest) {
	const { part, checkpoint } = keptPart(build, request);
	const eyeModel = reviewer(request.eyeModel ?? build.eyeModel);
	if (!(await run.effects.has(checkpoint)))
		throw new ExpectedCliError(
			`Checkpoint ${checkpoint} is not on this computer. Run adopt on the computer that built the part, or bring its task queue here first (harness task sync <remote>).`
		);
	// A shared part may keep per-page variants in files beside it: they are checked and landed with it.
	const beside = await run.effects.companions(checkpoint, part.target);
	const files = [part.target, part.test, ...beside];
	const dirty = await run.effects.changed(files);
	if (dirty.length)
		throw new ExpectedCliError(
			`These files have uncommitted changes: ${dirty.join(', ')}. Commit or discard them first.`
		);
	const judge = await run.ports.judge(run.plan, { target: build.target, parts: [part.name] });
	if (!judge)
		throw new ExpectedCliError(
			'This plan gives no judge (no design tree, or a MOCK build): there is no check to adopt against.'
		);
	const asked = await askedPart(run, build, part, judge);
	const here = {
		...build,
		judge,
		eyeModel,
		...(run.changeOut ? { changeOut: run.changeOut } : {})
	};
	return { part, checkpoint, files, judge, check: taskCheck(here, asked, judge) };
}

type Ready = Awaited<ReturnType<typeof ready>>;
/** What the check said of the candidate, and the commit that landed a pass. */
type Judged = { report?: PartReport; landed?: string };

/**
 * Put the candidate in the tree and run its check; a pass is landed by the build's own landing.
 * Anything else, an error included, leaves the files as HEAD has them.
 */
async function judged({ ports, effects }: AdoptRun, made: Ready): Promise<Judged> {
	const { part, checkpoint, files, judge, check } = made;
	await effects.restore(checkpoint, files);
	try {
		await ports.forget(judge, part);
		const ran = await effects.check(check.argv, check.timeoutMs);
		const report = await effects.report(judge, part);
		if (!ran || report?.verdict !== 'pass') {
			await effects.restore('HEAD', files);
			return { report };
		}
		return { report, landed: await ports.land([{ component: part.component, checkpoint, files }]) };
	} catch (error) {
		await effects.restore('HEAD', files);
		throw error;
	}
}

const words = (report?: PartReport) =>
	(report ? partReportSummary(report) : 'the check left no tester report').slice(0, told);

/** The verdict as the receipt keeps it: one tester row, a pass with the commit that landed it. */
function testerRow(made: Ready, outcome: Judged, minutes: number): TaskBuildStage {
	const short = made.checkpoint.slice(0, 10);
	const costUsd = outcome.report?.eyeReview?.costUsd ?? 0;
	const row = { stage: 'tester' as const, actor, minutes, costUsd };
	if (outcome.landed)
		return {
			...{ ...row, result: 'pass' },
			detail: `adopted checkpoint ${short} with no coder turn: ${words(outcome.report)}`
		};
	const detail = `kept candidate ${short} still fails: ${words(outcome.report)}`;
	return { ...row, result: 'fail', cause: 'contract', detail };
}

/**
 * `harness build adopt`: take the candidate a failed part kept, as its checkpoint has it, run
 * the part's declared check on it with the eye tier, and record the verdict in the receipt as a
 * tester row. A pass lands the candidate's own files on the build branch, so the parts that
 * compose it can be built by a continue. No task is queued, retried or worked: a coder is never
 * called, and the part's spent turns stay spent.
 */
export async function adoptKeptPart(run: AdoptRun, request: AdoptRequest): Promise<AdoptResult> {
	const { receipt, ports } = run;
	const build = receipt.taskBuild;
	if (!build || receipt.status === 'cancelled')
		throw new ExpectedCliError('This build keeps no candidates: it has no parts or was cancelled.');
	const made = await ready(run, build, request);
	const started = ports.now();
	const outcome = await judged(run, made);
	const row = testerRow(made, outcome, (ports.now() - started) / 60_000);
	made.part.stages.push(row);
	if (outcome.landed) made.part.landed = outcome.landed;
	receipt.costUsd += row.costUsd;
	await run.save(receipt);
	const { result, detail, costUsd } = row;
	return {
		...{ item: receipt.item, part: made.part.name, checkpoint: made.checkpoint },
		...{ result, detail, costUsd },
		...(outcome.landed ? { landed: outcome.landed } : {}),
		next: outcome.landed
			? `harness build continue ${receipt.item} builds the parts that compose it.`
			: 'The candidate stays failed and nothing was landed.'
	};
}
