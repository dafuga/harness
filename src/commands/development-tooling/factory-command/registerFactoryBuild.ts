// @harness-uid u_kw7hf3onif
import { factoryCommandModel } from './registerFactoryRun';
import type { Command } from 'commander';
import type { FactoryBuildCliOptions } from './factoryBuild.types';
import { runFactoryBuild } from './factoryBuildRunner';

/** Registers `harness build factory <name>`. */
export function registerFactoryBuild(build: Command): void {
	build
		.command('factory <name>')
		.description(
			'Build the approved factory plan in dependency waves, run each part on its test rows, then open a PR.'
		)
		.option('--budget-usd <amount>', 'Maximum spend in USD for the coding calls.')
		.option('--out <dir>', 'Output folder for built steps, judge rows and receipt.')
		.option('--no-publish', 'Complete and count the build locally without opening a PR.')
		.option('--parts <n>', 'Build only the first n parts in wave order; opens no PR.')
		.option('--model <model>', 'Use gpt-6-luna, gpt-6.1-terra:low or claude-haiku-5-5.')
		.option(
			'--max-model <model>',
			'Cap the AI model ladder at this model (or set HARNESS_FACTORY_MAX_MODEL).'
		)
		.option('--mock', 'Run offline with a fake model: 0 paid calls, prints the PR and opens none.')
		.option('--resume', 'Reuse already-built steps in --out that pass every judge row right now.')
		.option('--json', 'Print the complete build receipt as JSON.')
		.action(async (name: string, options: FactoryBuildCliOptions) => {
			const receipt = await runFactoryBuild(name, {
				root: process.cwd(),
				budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
				outDir: options.out,
				parts: options.parts ? Number(options.parts) : undefined,
				model: factoryCommandModel(options),
				maxModel: options.maxModel,
				mock: options.mock,
				resume: options.resume,
				publish: options.publish,
				sheetPng: true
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
					...receipt.steps
						.filter((s) => s.issue)
						.map((s) => `Tracker item for ${s.stepId}: ${s.issue?.id}`),
					receipt.pr
						? `PR ${receipt.pr.opened ? `opened: ${receipt.pr.url}` : `(not opened): ${receipt.pr.branch} — ${receipt.pr.title} — ${receipt.pr.files.length} files`}`
						: `PR: none (${receipt.status === 'complete' ? 'local build' : receipt.status === 'partial' ? 'partial run' : 'build failed'})`,
					`Build sheet: ${receipt.sheet.desktopPng ?? receipt.sheet.htmlPath}`,
					`Receipt: ${receipt.receiptPath}`
				].join('\n')
			);
		});
}
