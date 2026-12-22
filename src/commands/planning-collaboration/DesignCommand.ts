// @harness-uid u_mivrfzcqpq
import { registerPrototype } from './design-command/prototypeCommand';
import { BuildCommand } from '../development-tooling/BuildCommand';
import type { Command } from 'commander';
import { registerDesignEdits } from './design-command/registerDesignEdits';
import { registerDesignOutput } from './design-command/registerDesignOutput';
import { registerFactoryDesign } from './design-command/registerFactoryDesign';

/** `harness design`: agents author canvases of HTML artboards under `designs/`. */
export class DesignCommand {
	register(program: Command): void {
		const design = program
			.command('design')
			.description('Author, list and render design canvases of HTML artboards in designs/.')
			.option('--root <path>', 'Project root holding designs/.', process.cwd());
		new BuildCommand().registerMode(design, 'design');
		design
			.command('compose <page>')
			.description('Compose a mock page with a reusable layout and shared components.')
			.option(
				'--migrate',
				'Compose a Hub page from its approved desktop and phone images with Muse Ember.'
			)
			.option('--layout <name>', 'Reuse this layout or save it when missing.')
			.option('--pattern <kind>', 'Choose list or grid for a new layout.')
			.option('--reference <page...>', 'Use existing pages for layout and component references.')
			.option('--title <text>', 'Display title of the new page.')
			.option('--data <file>', 'Mock JSON containing summary and items.')
			.option('--screenshots', 'Save desktop and phone previews.')
			.option('--json', 'Print the output paths and reused components as JSON.')
			.action(async (page: string, options: { screenshots?: boolean; json?: boolean }) => {
				const { composeDesign } = await import('../../../scripts/designSpikeCommand');
				await composeDesign(design.opts().root, page, options);
			});
		registerFactoryDesign(design);
		registerPrototype(design);
		registerDesignEdits(design);
		registerDesignOutput(design);
	}
}
