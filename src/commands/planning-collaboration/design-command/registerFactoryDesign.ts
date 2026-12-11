// @harness-uid u_mivrfzcqpq
import type { Command } from 'commander';
import type { FactoryDesignCliOptions } from './factoryDesign.types';
import { approveFactoryDesign, runFactoryDesign } from './factoryDesignRunner';
import { isLegacyDesignFactory, runDesignViaFactory } from './factoryDesignViaFactory';

async function runCli(name: string, root: string, options: FactoryDesignCliOptions) {
	if (options.approve) {
		const record = await approveFactoryDesign(name, { root, commit: options.approve });
		console.log(
			options.json ? JSON.stringify(record, null, 2) : `Approved ${record.path} at ${record.commit}`
		);
		return;
	}
	const runner = isLegacyDesignFactory(options.legacy) ? runFactoryDesign : runDesignViaFactory;
	const receipt = await runner(name, {
		root,
		goal: options.goal,
		from: options.from,
		specPath: options.spec,
		budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
		outDir: options.out,
		reviewUrl: options.reviewUrl,
		mock: options.mock,
		item: options.item,
		model: options.model,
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
		.option('--model <model>', 'Use a single AI model (e.g. muse-ember-1.1) for drawing.')
		.option(
			'--max-model <model>',
			'Cap the AI model ladder at <model> (e.g. muse-ember-1.1 to prohibit Claude).'
		)
		.option('--budget-usd <amount>', 'Maximum spend in USD for drawing and fix rounds.')
		.option('--out <dir>', 'Output folder for generated Mermaid diagrams and review sheet PNGs.')
		.option(
			'--review-url <url>',
			'Optional review destination (refused if production in mock mode).'
		)
		.option('--mock', 'Run offline: a fake model and a fake tracker, zero paid calls.')
		.option(
			'--legacy',
			'Fall back to the legacy design factory implementation instead of DesignFactory.'
		)
		.option('--json', 'Print the full receipt as JSON.')
		.action(async (name: string, options: FactoryDesignCliOptions) => {
			const root = (design.opts().root as string | undefined) ?? process.cwd();
			await runCli(name, root, options);
		});
}
