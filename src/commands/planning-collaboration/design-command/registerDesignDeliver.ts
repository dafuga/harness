// @harness-uid u_snmywpvdwh
import type { Command } from 'commander';
import { DesignCanvasService } from '../../../services/planning-collaboration/design-canvas-service/DesignCanvasService';
import { trackerStage } from '../../../utils/projects-sessions/trackerPlanning';
import { renderDesign } from './renderDesign';

export function registerDesignDeliver(design: Command): void {
	const root = (command: Command) => command.optsWithGlobals<{ root: string }>().root;
	design
		.command('deliver <canvas>')
		.description('Render, commit, push, open PR, attach, land, and flag a finished design canvas.')
		.requiredOption('--item <id>', 'Tracker item id.')
		.option('--stage <stage>', 'idea, detail, design or build.', 'design')
		.option('--message <msg>', 'Commit message.')
		.option('--pr-title <title>', 'Pull request title.')
		.option('--flag-file <path>', 'JSON file with flag question, options, recommend, and summary.')
		.option('--viewer <url>', 'Hub project address, https://hub/projects/<id>.')
		.option('--no-render', 'Skip Playwright render step.')
		.option('--no-land', 'Skip tracker land step.')
		.option('--dry-run', 'Print planned commands without mutating git or tracker.')
		.action(async (canvas: string, options: Record<string, unknown>, command: Command) => {
			const { deliverDesign } =
				await import('../../../services/planning-collaboration/design-canvas-service/deliverDesign');
			const { attachCanvas } =
				await import('../../../services/planning-collaboration/design-canvas-service/attachCanvas');
			const service = new DesignCanvasService(root(command));
			service.read(canvas);
			const result = await deliverDesign(
				{
					root: service.root,
					canvas,
					item: String(options.item),
					stage: trackerStage(String(options.stage ?? 'design')),
					message: options.message ? String(options.message) : undefined,
					prTitle: options.prTitle ? String(options.prTitle) : undefined,
					flagFile: options.flagFile ? String(options.flagFile) : undefined,
					viewer: options.viewer ? String(options.viewer) : undefined,
					render: options.render !== false,
					land: options.land !== false,
					dryRun: Boolean(options.dryRun)
				},
				{
					renderCanvas: (name) => renderDesign(service, name, { theme: 'both' }),
					attach: (name, opts) => {
						const artifact = attachCanvas(service.read(name), {
							root: opts.root,
							item: opts.item,
							stage: opts.stage,
							viewer: opts.viewer
						});
						return { url: artifact.links?.[0]?.url };
					}
				}
			);
			console.log(
				result.dryRun
					? result.commands.join('\n')
					: `Delivered ${canvas} (${result.prUrl ?? 'no PR'}).`
			);
		});
}
