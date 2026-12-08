// @harness-uid u_kw7hf3onif
import type { Command } from 'commander';
import type { FactoryPlanCliOptions } from './factoryPlan.types';
import { runFactoryPlan } from './factoryPlanRunner';

/** Registers `harness plan factory <name>`. */
export function registerFactoryPlan(plan: Command): void {
	plan
		.command('factory <name>')
		.description(
			'Plan an approved factory design into steps, contracts, judge rows and review table.'
		)
		.option('--budget-usd <amount>', 'Maximum spend in USD for planning calls.')
		.option('--out <dir>', 'Output folder for the plan JSON and review table picture.')
		.option('--mock', 'Run offline with zero paid model calls.')
		.option('--json', 'Print the complete plan receipt as JSON.')
		.action(async (name: string, options: FactoryPlanCliOptions) => {
			const receipt = await runFactoryPlan(name, {
				root: process.cwd(),
				budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
				outDir: options.out,
				mock: options.mock
			});
			if (options.json) {
				console.log(JSON.stringify(receipt, null, 2));
				return;
			}
			console.log([receipt.tableMarkdown, '', receipt.review.question].join('\n'));
		});
}
