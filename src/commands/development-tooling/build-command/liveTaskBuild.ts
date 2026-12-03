// @harness-uid u_kw7hf3onif
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { changeLookup } from './buildChangeLookup';
import { publishedBuildPlan } from './publishedBuildPlan';
import { taskBuildPorts } from './buildTaskPorts';
import { newTaskBuild, runTaskBuild } from './buildTaskStages';
import { writeLiveReceipt } from './liveReceipt';
import type { BuildOptions } from './buildStages.types';
import type { TaskBuild } from './buildTask.types';
import type { LiveReceipt } from './liveReceipt.types';

const intelligences = ['low', 'medium', 'high', 'xhigh', 'max'] as const;

/** Hand a page with an approved design and a published plan to the Harness task queue. */
export async function startTaskBuild(receipt: LiveReceipt, commit: string, options: BuildOptions) {
	const root = process.cwd();
	const plan = await publishedBuildPlan(root, receipt.name);
	if (!plan) return undefined;
	const target = options.target ?? receipt.inventory.target?.source;
	if (!target)
		throw new ExpectedCliError(
			'This page has no route yet. Name the file to create with --target.'
		);
	const intelligence = (options.intelligence ?? 'medium') as TaskBuild['intelligence'];
	if (!intelligences.includes(intelligence))
		throw new ExpectedCliError('--intelligence must be one of ' + intelligences.join(', ') + '.');
	const model = options.model ?? 'claude-haiku-5-5';
	const concurrency = positive(options.concurrency, '--concurrency', true);
	const reserveUsd = positive(options.reserveUsd, '--reserve-usd', false);
	const base = receipt.inventory.baseCommit;
	receipt.taskBuild = newTaskBuild(receipt.item, plan, target, {
		codeModel: model,
		intelligence,
		...(concurrency ? { concurrency } : {}),
		...(reserveUsd ? { reserveUsd } : {}),
		base,
		changeOut: join(root, '.cache/harness/build-change', receipt.item),
		...(await changeLookup(root, plan, target, base))
	});
	return continueTaskBuild(receipt, commit);
}

function positive(value: string | undefined, flag: string, whole: boolean) {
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
	let previous = commit;
	const save = async (next: LiveReceipt) => {
		previous = await writeLiveReceipt(next, previous);
	};
	return runTaskBuild(receipt, plan, taskBuildPorts(process.cwd(), receipt.item), save);
}
