// @harness-uid u_kw7hf3onif
import type { Command } from 'commander';
import { join } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';
import { adoptKeptPart } from './buildAdopt';
import type { AdoptRequest, AdoptResult } from './buildAdopt.types';
import { adoptEffects } from './buildAdoptEffects';
import { taskBuildPorts } from './buildTaskPorts';
import type { TaskBuildPorts } from './buildTask.types';
import { publishingReceipt, readLiveReceipt, writeLiveReceipt } from './liveReceipt';
import type { LiveReceipt } from './liveReceipt.types';
import { publishedBuildPlan } from './publishedBuildPlan';

/**
 * Adopt a kept candidate of the live build `item`, in the build's own tree (the working
 * folder). `ports` are the build's ports; a test gives its own to prove no coder is reached.
 */
export async function adoptLive(
	item: string,
	request: AdoptRequest,
	ports?: TaskBuildPorts
): Promise<AdoptResult> {
	const root = process.cwd();
	const current = await readLiveReceipt(item);
	if (!current)
		throw new ExpectedCliError(
			'Unknown build item. Use its full ID and fetch its build branch on a new checkout.'
		);
	const { receipt } = current;
	const plan = await publishedBuildPlan(root, receipt.name);
	if (!plan || plan.folder !== receipt.taskBuild?.plan)
		throw new ExpectedCliError('The published plan for this build changed or is missing.');
	let previous = current.commit;
	const save = async (next: LiveReceipt) => {
		previous = await writeLiveReceipt(next, previous);
	};
	const run = {
		...{ receipt, plan, save, effects: adoptEffects(root) },
		ports: ports ?? taskBuildPorts(root, item),
		changeOut: join(root, '.cache/harness/build-change', item)
	};
	return publishingReceipt(item, () => adoptKeptPart(run, request));
}

const line = (result: AdoptResult) =>
	[
		`${result.result === 'pass' ? 'PASS' : 'FAIL'} ${result.part} (${result.item}), checkpoint ${result.checkpoint}`,
		result.detail,
		...(result.landed ? [`Landed in ${result.landed}.`] : []),
		`Eye review USD ${result.costUsd.toFixed(4)}; coder turns: 0.`,
		result.next
	].join('\n');

/** Register `harness build adopt`: a failed part's kept candidate, re-checked and landed with no coder turn. */
export function registerAdopt(build: Command) {
	build
		.command('adopt <item>')
		.description(
			'Adopt the candidate a failed part kept: check it again with the eye tier and land a pass. No coder turn.'
		)
		.requiredOption('--part <name>', "The failed part's plan name.")
		.option('--checkpoint <commit>', 'The kept checkpoint; must be the one the receipt keeps.')
		.option(
			'--eye-model <id>',
			"Eye reviewer of the check: always claude-haiku-5-5:max (the build's own, when it kept one)."
		)
		.option('--json', 'Print the result as JSON.')
		.action(async (item: string, options: AdoptRequest & { json?: boolean }) => {
			const { json, ...request } = options;
			const result = await adoptLive(item, request);
			console.log(json ? JSON.stringify(result, null, 2) : line(result));
			if (result.result === 'fail') process.exitCode = 1;
		});
}
