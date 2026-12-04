// @harness-uid u_kw7hf3onif
import { planTarget, designTarget } from './build-command/designPlanModes';
import { designChange } from './build-command/designChange';
import { designFromReferences, drawsDesign } from './build-command/designFromReferences';
import { Option, type Command } from 'commander';
import { ExpectedCliError } from '../../core/errors';
import { startLiveBuild, manageLiveBuild } from './build-command/liveBuild';

import { previewBuild } from './build-command/previewBuild';
import { manageBuild, startBuild } from './build-command/mockBuild';
import type { BuildKind, BuildOptions } from './build-command/buildStages.types';

/** Code-stage options for a page with a published plan. */
function codeOptions(command: Command) {
	return command
		.option('--model <id>', 'Model that writes the code (default claude-haiku-5-5).')
		.addOption(
			new Option('--intelligence <level>', 'Code model effort.').choices([
				'low',
				'medium',
				'high',
				'xhigh',
				'max'
			])
		)
		.option('--target <path>', 'Route file to create when the page has none yet.');
}

export class BuildCommand {
	register(program: Command) {
		const build = program
			.command('build')
			.description('Design, review and build a page, component or feature.');
		for (const kind of ['component', 'page', 'feature'] as const) {
			codeOptions(build.command(kind + ' <name>'))
				.option('--verbose', 'Include contract paths, module IDs and source revisions.')
				.option('--json', 'Print the full machine-readable result.')
				.option('--goal <text>', 'What to create or change.')
				.option('--from <item>', 'Use an existing tracker request.')
				.option('--budget-usd <amount>', 'Maximum total model spend.')
				.addOption(new Option('--design-tier <tier>').choices(['variant', 'page', 'core']))
				.option('--video', 'Include a walkthrough.')
				.addOption(
					new Option('--plan', 'Map the modules and stop before writing.').conflicts([
						'design',
						'dryRun'
					])
				)
				.addOption(
					new Option('--design', 'Produce or reuse the design and stop for review.').conflicts([
						'plan',
						'dryRun'
					])
				)
				.option('--dry-run', 'Show the stages and estimate.')
				.option('--mock', 'Use the offline fixture adapters.')
				.action(async (name: string, options: BuildOptions) =>
					this.print(await this.start(kind, name, options))
				);
		}
		this.registerActions(build);
	}

	private registerActions(build: Command) {
		for (const action of ['status', 'continue', 'cancel']) {
			const step = build.command(action + ' <item>').option('--mock', 'Use the offline tracker.');
			if (action === 'status') step.option('--json', 'Print the build receipt as JSON.');
			if (action === 'continue')
				step.option('--mock-review <item>', 'Simulate approval for this offline item.');
			step.action(async (item: string, options: { mock?: boolean; mockReview?: string }) => {
				if (this.offline(options))
					return this.print(manageBuild(action, item, true, options.mockReview));
				if (options.mockReview) throw new ExpectedCliError('--mock-review requires mock mode.');
				return this.print(await manageLiveBuild(action, item));
			});
		}
	}

	private offline(options: BuildOptions) {
		return options.mock === true || process.env.HARNESS_BUILD_MOCK === '1';
	}

	registerPlan(program: Command) {
		this.registerMode(
			program
				.command('plan')
				.description('Plan a page, component or feature from its approved designs.'),
			'plan'
		);
	}

	registerMode(command: Command, mode: 'design' | 'plan') {
		for (const kind of ['page', 'component', 'feature'] as const) {
			const target = command
				.command(kind + ' <name>')
				.option('--json', 'Print the complete receipt.')
				.option('--verbose', 'Include the run directory, model, routing and cost receipts.')
				.option('--budget-usd <amount>', 'Maximum model spend.');
			if (mode === 'design')
				target
					.option('--goal <text>', 'Design request.')
					.option('--from <item>', 'Use an existing design request.')
					.option('--reference <picture...>', "Redraw the page's own approved pictures.")
					.option('--style <picture...>', 'Look only: PNGs or saved approved pages.')
					.option('--content <file...>', 'Content only: old screenshots or source.')
					.option('--over <page>', 'Saved approved page a dialog sits over.')
					.option('--change <text>', 'Redraw the approved design with this one change.')
					.option('--model <rung>', 'First model for a drawing: haiku, sonnet or opus.');
			target.action(async (name: string, options: BuildOptions) =>
				this.print(await this.start(kind, name, { ...options, [mode]: true }))
			);
		}
	}

	private async start(kind: BuildKind, name: string, options: BuildOptions) {
		if (options.plan) return planTarget(kind, name, options);
		if (options.design && options.change !== undefined) return designChange(kind, name, options);
		if (this.offline(options)) return startBuild(kind, name, options);
		if (options.design && drawsDesign(options)) return designFromReferences(kind, name, options);
		if (options.design) {
			const result = await designTarget(kind, name, options);
			if (result) return result;
		}
		if (options.dryRun) return previewBuild(kind, name, options);
		return startLiveBuild(kind, name, options);
	}

	private print(result: Awaited<ReturnType<BuildCommand['start']>>) {
		if (typeof result === 'string') console.log(result);
		else {
			console.log(JSON.stringify(result, null, 2));
			if ('status' in result && result.status === 'blocked') process.exitCode = 1;
		}
	}
}
