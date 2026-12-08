// @harness-uid u_mivrfzcqpq
import type { Command } from 'commander';
import type { FactoryDesignCliOptions } from './factoryDesign.types';
import { runFactoryDesign } from './factoryDesignRunner';

/** Registers `harness design factory <name>` for drawing and checking factory.json v1 designs. */
export function registerFactoryDesign(design: Command): void {
	design
		.command('factory <name>')
		.description(
			'Draw designs/factories/<Name>/factory.json, render its review sheet, and post for review.'
		)
		.option('--goal <text>', 'Short brief describing the factory.')
		.option('--from <item>', 'Existing tracker request id.')
		.option('--spec <path>', 'Feature specification path to draw from.')
		.option('--budget-usd <amount>', 'Maximum spend in USD for drawing and self-fix rounds.')
		.option('--out <dir>', 'Output folder for generated Mermaid diagrams and review sheet PNGs.')
		.option(
			'--review-url <url>',
			'Optional review destination (refused if production in mock mode).'
		)
		.option('--mock', 'Run offline with mock fixtures and zero paid model calls.')
		.option('--json', 'Print the full receipt as JSON.')
		.action(async (name: string, options: FactoryDesignCliOptions) => {
			const root = (design.opts().root as string | undefined) ?? process.cwd();
			const receipt = await runFactoryDesign(name, {
				root,
				goal: options.goal,
				from: options.from,
				specPath: options.spec,
				budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
				outDir: options.out,
				reviewUrl: options.reviewUrl,
				mock: options.mock
			});
			if (options.json) {
				console.log(JSON.stringify(receipt, null, 2));
				return;
			}
			console.log(
				[
					`${receipt.name} (${receipt.mode}) — ${receipt.factoryPath}`,
					`Blob: ${receipt.blob}`,
					`Sheet: ${receipt.sheetHtmlPath}`,
					`Review: ${receipt.review.question}`
				].join('\n')
			);
		});
}
