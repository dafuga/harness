// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { refuseDesignRouteWhenApproved } from './approvedBuildDesign';
import { changeLookup } from './buildChangeLookup';
import { commandEffort, commandModel, commandModelSpec, isHaikuMaxSpec } from './commandModelRoute';
import { readPlanMarks, withPlanMarks } from './componentRegistryPlan';
import { buildEyeModel } from './part-tester/partEyeModel';
import { publishedBuildPlan } from './publishedBuildPlan';
import { checkPlanApproval } from './planApprovalGate';
import { taskBuildPorts } from './buildTaskPorts';
import { newTaskBuild } from './buildTaskStages';
import { buildRegistry } from './componentRegistryLive';
import { runListedBuild } from './componentRegistryRun';
import { writeLiveReceipt } from './liveReceipt';
import type { BuildOptions } from './buildStages.types';
import type { TaskBuild } from './buildTask.types';
import type { LiveReceipt } from './liveReceipt.types';

const intelligences = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

/** Build the initial task-build state for a page with a published plan; undefined when none exists. */
export async function prepareTaskBuild(
	receipt: LiveReceipt,
	options: BuildOptions
): Promise<TaskBuild | undefined> {
	const root = process.cwd();
	const saved = await resolveBuildPlan(root, receipt, options.parts);
	if (!saved) return undefined;
	// The build decides no reuse of its own: it reads the marks the plan was given.
	const plan = withPlanMarks(saved, await readPlanMarks(root, saved.folder));
	const target = options.target ?? receipt.inventory.target?.source;
	if (!target)
		throw new ExpectedCliError(
			'This page has no route yet. Name the file to create with --target.'
		);
	const base = receipt.inventory.baseCommit;
	return newTaskBuild(receipt.item, plan, target, {
		...coderOptions(options),
		base,
		changeOut: join(root, '.cache/harness/build-change', receipt.item),
		...(await changeLookup(root, plan, target, base))
	});
}

async function resolveBuildPlan(root: string, receipt: LiveReceipt, parts: string | undefined) {
	if (receipt.kind !== 'page') {
		if (parts !== undefined)
			throw new ExpectedCliError('--parts is only supported for page builds.');
		return undefined;
	}
	const plan = await publishedBuildPlan(root, receipt.name);
	if (!plan) {
		const stale = await publishedBuildPlan(root, receipt.name, { includeStale: true });
		if (stale) await checkPlanApproval(root, stale);
		if (parts !== undefined)
			throw new ExpectedCliError('--parts requires a published plan. Run harness plan page first.');
		return undefined;
	}
	// Nothing is built from a plan Daniel has not approved as it stands now.
	await checkPlanApproval(root, plan);
	return plan;
}

/**
 * Refuse to queue or create a `Build page: <Page>` tracker item without an approved plan.
 * Checks any existing or stale published plan through `checkPlanApproval`; when none exists,
 * surfaces the approved-design refusal if a design is approved, otherwise refuses outright.
 */
export async function requireApprovedPagePlan(root: string, name: string): Promise<void> {
	const plan = await publishedBuildPlan(root, name);
	if (plan) {
		await checkPlanApproval(root, plan);
		return;
	}
	const stale = await publishedBuildPlan(root, name, { includeStale: true });
	if (stale) {
		await checkPlanApproval(root, stale);
		return;
	}
	await refuseDesignRouteWhenApproved('page', name, root);
	throw new ExpectedCliError(
		`${name} has no approved plan in this checkout, so no "Build page: ${name}" tracker item will be created. Run \`harness design page ${name}\` and \`harness plan page ${name}\` before building.`
	);
}

/** The reviewer of a build's failed parts, as its receipt keeps it; a model no runner calls is refused. */
function eyeOption(asked?: string) {
	try {
		return buildEyeModel(asked);
	} catch (error) {
		throw new ExpectedCliError(`--eye-model: ${error instanceof Error ? error.message : error}.`);
	}
}

/** The code model, the eye reviewer and the limits of a build, from its command line. */
export function coderOptions(options: BuildOptions) {
	if (!isHaikuMaxSpec(options.model))
		throw new ExpectedCliError(`--model must be ${commandModelSpec}.`);
	const intelligence = (options.intelligence ?? commandEffort) as TaskBuild['intelligence'];
	if (!intelligences.includes(intelligence))
		throw new ExpectedCliError('--intelligence must be one of ' + intelligences.join(', ') + '.');
	const concurrency = positiveOption(options.concurrency, '--concurrency', true);
	const reserveUsd = positiveOption(options.reserveUsd, '--reserve-usd', false);
	return {
		codeModel: commandModel,
		intelligence: commandEffort,
		// A coder the caller named is kept for every round: the fallback coder never takes one.
		...(options.model === undefined ? {} : { coderNamed: true }),
		eyeModel: eyeOption(options.eyeModel),
		...(concurrency ? { concurrency } : {}),
		...(reserveUsd ? { reserveUsd } : {}),
		...(options.parts !== undefined ? { parts: options.parts } : {})
	};
}

/** Hand a page with an approved design and a published plan to the Harness task queue. */
export async function startTaskBuild(receipt: LiveReceipt, commit: string, options: BuildOptions) {
	receipt.taskBuild ??= await prepareTaskBuild(receipt, options);
	if (!receipt.taskBuild) return undefined;
	return continueTaskBuild(receipt, commit);
}

/** Validate a positive numeric CLI flag, refusing zero, negative, non-finite or fractional whole counts. */
export function positiveOption(value: string | undefined, flag: string, whole: boolean) {
	if (value === undefined) return undefined;
	const amount = Number(value);
	if (!(amount > 0) || !Number.isFinite(amount) || (whole && !Number.isInteger(amount)))
		throw new ExpectedCliError(`${flag} must be a positive ${whole ? 'whole ' : ''}number.`);
	return amount;
}

export async function continueTaskBuild(receipt: LiveReceipt, commit: string) {
	const plan = await publishedBuildPlan(process.cwd(), receipt.name);
	if (!plan || plan.folder !== receipt.taskBuild?.plan)
		throw new ExpectedCliError('The published plan for this build changed or is missing.');
	await checkPlanApproval(process.cwd(), plan);
	let previous = commit;
	const save = async (next: LiveReceipt) => {
		previous = await writeLiveReceipt(next, previous);
	};
	const root = process.cwd();
	// The page being built owns what its plan proposed on the shared-component list.
	const ports = { ...taskBuildPorts(root, receipt.item), registry: buildRegistry(root, plan.name) };
	return runListedBuild(receipt, plan, ports, save);
}
