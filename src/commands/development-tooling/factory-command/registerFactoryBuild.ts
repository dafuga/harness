// @harness-uid u_kw7hf3onif
import { replayJudgeBuiltFactory } from './factoryBuildReplayJudge';
import { factoryCommandModel } from './registerFactoryRun';
import { registerFactoryReferenceCheck } from './factoryReferenceCli';
import type { Command } from 'commander';
import type { FactoryBuildCliOptions } from './factoryBuild.types';
import { runFactoryBuild } from './factoryBuildRunner';

/** Registers `harness build factory <name>`. */
export function registerFactoryBuild(build: Command): void {
	registerReplay(build);
	registerFactoryReferenceCheck(build, 'build');
	build
		.command('factory <name>')
		.description(
			'Build the approved factory plan in dependency waves, run each part on its test rows, then open a PR.'
		)
		.option('--budget-usd <amount>', 'Maximum spend in USD for the coding calls.')
		.option('--out <dir>', 'Output folder for built steps, judge rows and receipt.')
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
						: `PR: none (${receipt.status === 'failed' ? 'build failed' : 'local --parts run'})`,
					`Build sheet: ${receipt.sheet.desktopPng ?? receipt.sheet.htmlPath}`,
					`Receipt: ${receipt.receiptPath}`
				].join('\n')
			);
		});
}

function registerReplay(build: Command) {
	build
		.command('judge <name>')
		.description('Run the factory judge on trusted local step files without model calls.')
		.option('--out <dir>', 'Built factory directory containing steps.')
		.option('--plan <file>', 'Factory plan JSON file.')
		.option('--design <file>', 'Factory design JSON file.')
		.option('--json', 'Print the judge results as JSON.')
		.action(
			async (
				name: string,
				options: { out?: string; plan?: string; design?: string; json?: boolean }
			) => {
				const result = await replayJudgeBuiltFactory(name, {
					root: process.cwd(),
					outDir: options.out,
					planPath: options.plan,
					designPath: options.design
				});
				if (!result.passed) process.exitCode = 1;
				if (options.json) console.log(JSON.stringify(result, null, 2));
				else {
					for (const step of result.parts) console.log(step.stepId + ' ' + step.status);
					const { passed, failed, noExpectedValues } = result.counts;
					console.log(
						`${passed} passed, ${failed} failed, ${noExpectedValues} with no expected values yet`
					);
				}
			}
		);
}
