// @harness-uid u_mivrfzcqpq
import { factoryCommandModel } from '../../development-tooling/factory-command/registerFactoryRun';
import type { Command } from 'commander';
import type { FactoryDesignCliOptions } from './factoryDesign.types';
import { approveFactoryDesign } from './factoryDesignRunner';
import { runDesignViaFactory } from './factoryDesignViaFactory';

async function runCli(name: string, root: string, options: FactoryDesignCliOptions) {
	if (options.approve) {
		const record = await approveFactoryDesign(name, { root, commit: options.approve });
		console.log(
			options.json ? JSON.stringify(record, null, 2) : `Approved ${record.path} at ${record.commit}`
		);
		return;
	}
	const receipt = await runDesignViaFactory(name, {
		root,
		goal: options.goal,
		from: options.from,
		specPath: options.spec,
		budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
		outDir: options.out,
		reviewUrl: options.reviewUrl,
		mock: options.mock,
		item: options.item,
		model: factoryCommandModel(options),
		maxModel: options.maxModel
	});
	if (options.json) {
		console.log(JSON.stringify(receipt, null, 2));
		return;
	}
	console.log(
		[
			`${receipt.name} (${receipt.mode}) — ${receipt.factoryPath}`,
			`Sheet: ${receipt.sheet.path ?? receipt.sheetHtmlPath}`,
			`Commit: ${receipt.ask.commit}`,
			`Asked (${receipt.ask.notifier}): ${receipt.ask.text}`
		].join('\n')
	);
}

/** Registers `harness design factory <name>` for drawing, asking about and approving factory.json. */
export function registerFactoryDesign(design: Command): void {
	design
		.command('factory <name>')
		.description(
			'Draw designs/factories/<Name>/factory.json and sheet.png, commit them and ask Chief of Staff.'
		)
		.option('--goal <text>', 'Brief of 5-15 lines describing the factory.')
		.option('--from <item>', 'Existing tracker request id.')
		.option('--spec <path>', 'Brief file of 5-15 lines to draw from.')
		.option('--item <id>', 'Tracker item that receives the review question.')
		.option('--approve <commit>', 'Record approval of factory.json at <commit> in approved.json.')
		.option('--model <model>', 'Use gpt-6-luna or gpt-6.1-terra:low.')
		.option('--max-model <model>', 'Cap the model ladder.')
		.option('--budget-usd <amount>', 'Maximum spend in USD for drawing and fix rounds.')
		.option('--out <dir>', 'Output folder for generated Mermaid diagrams and review sheet PNGs.')
		.option(
			'--review-url <url>',
			'Optional review destination (refused if production in mock mode).'
		)
		.option('--mock', 'Run offline: a fake model and a fake tracker, zero paid calls.')
		.option('--json', 'Print the full receipt as JSON.')
		.action(async (name: string, options: FactoryDesignCliOptions) => {
			const root = (design.opts().root as string | undefined) ?? process.cwd();
			await runCli(name, root, options);
		});
}
