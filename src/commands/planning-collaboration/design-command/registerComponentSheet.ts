import type { Command } from 'commander';
import { ExpectedCliError } from '../../../core/errors';
import { buildComponentSheet } from './componentSheet';
import type { ComponentSheetCliOptions } from './componentSheet.types';

/** Registers `harness design component-sheet <Name>`: one component sheet per accepted contract. */
export function registerComponentSheet(design: Command): void {
	design
		.command('component-sheet <name>')
		.description(
			'Write a per-component sheet: desktop/tablet/phone design previews of its module example, inputs, outputs, actions, states and factory ownership.'
		)
		.option('--from <path>', 'Exact component file (skips name resolution).')
		.option('--out <dir>', 'Output folder (default output/component-sheets/<Name>).')
		.option('--skip-png', 'Write artboards and the sheet without PNG renders.')
		.option('--json', 'Print JSON only.')
		.action(async (name: string, options: ComponentSheetCliOptions, command: Command) => {
			const root = command.optsWithGlobals<{ root?: string }>().root ?? process.cwd();
			const result = await buildComponentSheet({
				root,
				name,
				from: options.from,
				outDir: options.out,
				skipPngRender: options.skipPng
			});
			if (options.json) {
				console.log(JSON.stringify(result, null, 2));
			} else {
				console.log(
					[
						`${result.name} — ${result.path}`,
						`Sheet: ${result.sheetHtml}`,
						`Previews: ${result.previews.length} (factory records: ${result.ownership.records.length})`
					].join('\n')
				);
			}
			if (result.errors.length) {
				throw new ExpectedCliError(`component-sheet: ${result.errors.join('; ')}`);
			}
		});
}
