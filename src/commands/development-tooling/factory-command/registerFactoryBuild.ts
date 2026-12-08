// @harness-uid u_kw7hf3onif
import type { Command } from 'commander';
import type { FactoryBuildCliOptions } from './factoryBuild.types';
import { runFactoryBuild } from './factoryBuildRunner';

/** Registers `harness build factory <name>`. */
export function registerFactoryBuild(build: Command): void {
	build
		.command('factory <name>')
		.description(
			'Build a planned factory bottom-up in dependency waves, judged by the contract tester.'
		)
		.option('--budget-usd <amount>', 'Maximum spend in USD for coding and review calls.')
		.option('--out <dir>', 'Output folder for built steps, judge rows and receipt.')
		.option('--mock', 'Run offline with zero paid model calls.')
		.option('--json', 'Print the complete build receipt as JSON.')
		.action(async (name: string, options: FactoryBuildCliOptions) => {
			const receipt = await runFactoryBuild(name, {
				root: process.cwd(),
				budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
				outDir: options.out,
				mock: options.mock
			});
			if (receipt.status === 'failed') process.exitCode = 1;
			if (options.json) {
				console.log(JSON.stringify(receipt, null, 2));
				return;
			}
			console.log(
				[
					`${receipt.name} (${receipt.mode}) — ${receipt.status}`,
					`Waves: ${receipt.waves.length} · Steps: ${receipt.steps.length} · Factories built: ${receipt.factoriesBuilt}`,
					`Judge hash: ${receipt.judgeHash}`,
					`Receipt: ${receipt.receiptPath}`
				].join('\n')
			);
		});
}
