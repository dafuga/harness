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
		const guide = [
			'',
			'Model guidance for design compose',
			'Search harness design components [name] --json before adding a component.',
			'Rename when only the name changes. Merge duplicate roles into the second component.',
			'Check props, slots, actions, accessibility and states before applying a merge.',
			'Preview first. Use --apply only after reviewing affected designs and source consumers.',
			'Recompose affected pages with the original inputs, then run plan compose, build compose and test.',
			'This changes design discovery only. Existing Svelte imports and Hub migration adapters stay intact.'
		].join('\n');
		design.addHelpText('after', guide);
		design
			.command('components [name]')
			.description('Search the shared component catalog and its former names.')
			.option('--json', 'Include inputs, slots, implementation paths and known Svelte consumers.')
			.addHelpText('after', guide)
			.action(async (name: string | undefined, options) => {
				const { componentCommand } = await import('../../../scripts/DesignFactory.component');
				componentCommand(design.opts().root, undefined, options, name);
			});
		const edit = (operation: 'rename' | 'merge') => {
			design
				.command(operation + ' <from> <to>')
				.description(
					operation === 'rename'
						? 'Rename a design component while keeping its implementation.'
						: 'Merge a design component into an existing compatible component.'
				)
				.option('--apply', 'Save to designs/components.json. Default is a read-only preview.')
				.option('--json', 'Print the change and affected designs as JSON.')
				.addHelpText('after', guide)
				.action(async (from: string, to: string, options) => {
					const { componentCommand } = await import('../../../scripts/DesignFactory.component');
					componentCommand(design.opts().root, { operation, from, to }, options);
				});
		};
		edit('rename');
		edit('merge');
		design
			.command('compose <page>')
			.addHelpText('after', guide)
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
				const { composeDesign } = await import('../../../scripts/DesignFactory.designCommand');
				await composeDesign(design.opts().root, page, options);
			});
		registerFactoryDesign(design);
		registerPrototype(design);
		registerDesignEdits(design);
		registerDesignOutput(design);
	}
}
