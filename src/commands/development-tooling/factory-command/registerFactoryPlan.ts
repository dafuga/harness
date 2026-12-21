// @harness-uid u_kw7hf3onif
import { factoryCommandModel } from './registerFactoryRun';
import type { Command } from 'commander';
import type { FactoryPlanCliOptions } from './factoryPlan.types';
import { ExpectedCliError } from '../../../core/errors';
import { approveFactoryPlan, runFactoryPlan } from './factoryPlanRunner';
import { registerFactoryReferenceCheck } from './factoryReferenceCli';

async function runCli(name: string, options: FactoryPlanCliOptions) {
	const root = process.cwd();
	if (options.approve) {
		const record = approveFactoryPlan(name, { root, commit: options.approve, outDir: options.out });
		console.log(
			options.json ? JSON.stringify(record, null, 2) : `Approved ${record.path} at ${record.commit}`
		);
		return;
	}
	if (options.approver !== undefined && options.approver !== 'coordinator')
		throw new ExpectedCliError(`--approver takes coordinator, not ${options.approver}.`);
	const receipt = await runFactoryPlan(name, {
		root,
		approver: options.approver,
		budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
		outDir: options.out,
		mock: options.mock,
		item: options.item,
		maxModel: options.maxModel,
		model: factoryCommandModel(options)
	});
	if (options.json) {
		console.log(JSON.stringify(receipt, null, 2));
		return;
	}
	console.log(
		[
			receipt.tableMarkdown,
			'',
			`Commit: ${receipt.ask.commit}`,
			`Asked (${receipt.ask.notifier}): ${receipt.ask.text}`
		].join('\n')
	);
}

/** Registers `harness plan factory <name>` for planning, asking about and approving plan.json. */
export function registerFactoryPlan(plan: Command): void {
	registerFactoryReferenceCheck(plan, 'plan');
	plan
		.command('factory <name>')
		.description(
			'Plan an approved factory design into parts, contracts and test rows; commit plan.json and ask.'
		)
		.option('--budget-usd <amount>', 'Maximum spend in USD for planning calls.')
		.option('--out <dir>', 'Folder inside the repo for plan.json and the review table picture.')
		.option('--item <id>', 'Tracker item that receives the review question.')
		.option('--approve <commit>', 'Record approval of plan.json at <commit> in approved.json.')
		.option(
			'--approver <role>',
			'coordinator: approve plan.json after the plan self-check and note it on --item instead of asking Chief of Staff.'
		)
		.option('--max-model <model>', 'Cap the model ladder.')
		.option('--model <model>', 'Pin a single AI model rung (`model` or `model:effort`).')
		.option('--mock', 'Run offline: a fake model and a fake tracker, zero paid calls.')
		.option('--json', 'Print the complete plan receipt as JSON.')
		.action(async (name: string, options: FactoryPlanCliOptions) => runCli(name, options));
}
