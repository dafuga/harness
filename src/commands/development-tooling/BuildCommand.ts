// @harness-uid u_kw7hf3onif
import { Option, type Command } from 'commander';
import { ExpectedCliError } from '../../core/errors';
import { startLiveBuild, manageLiveBuild } from './build-command/liveBuild';
import { savePageDesign } from './build-command/pageDesignManifest';
import { generateDesignPlan } from './build-command/generateDesignPlan';
import { formatDesignOnlyPlan } from './build-command/designOnlyPlan';
import { approvedBuildDesign } from './build-command/approvedBuildDesign';
import { formatBuildPlan } from './build-command/buildOutput';
import { planBuild } from './build-command/planBuild';
import { previewBuild } from './build-command/previewBuild';
import { manageBuild, startBuild } from './build-command/mockBuild';
import type { BuildKind, BuildOptions } from './build-command/buildStages.types';

export class BuildCommand {
	register(program: Command) {
		const build = program
			.command('build')
			.description('Design, review and build a page, component or feature.');
		for (const kind of ['component', 'page', 'feature'] as const) {
			build
				.command(kind + ' <name>')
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

	private async start(kind: BuildKind, name: string, options: BuildOptions) {
		const detailed = options.json === true || options.verbose === true;
		if (options.plan) {
			if (kind === 'page' && this.offline(options))
				throw new ExpectedCliError(
					'Page plan generation needs a live model. Mock mode made no model call.'
				);
			const budget = Number(options.budgetUsd ?? 5);
			if (!Number.isFinite(budget) || budget <= 0)
				throw new ExpectedCliError('Plan budget must be positive.');
			if (kind === 'page') {
				const plan = await generateDesignPlan(name, process.cwd(), budget);
				return detailed ? plan : formatDesignOnlyPlan(plan);
			}
			const plan = await planBuild(kind, name, process.cwd());
			return detailed ? plan : formatBuildPlan(plan);
		}
		if (this.offline(options)) return startBuild(kind, name, options);
		if (options.design) {
			const approved = await approvedBuildDesign(kind, name);
			if (approved && kind === 'page') {
				const saved = await savePageDesign(process.cwd(), name, approved.design);
				if (detailed)
					return {
						mode: 'design',
						status: 'approved',
						generation: 'skipped',
						costUsd: 0,
						...saved
					};
				return [
					name + ' — approved design',
					'Artboard | Picture',
					'--- | ---',
					...saved.artboards.map((a) => a.name + ' | ' + a.path),
					'Saved manifest ' + saved.manifest
				].join('\n');
			}
			if (approved && !detailed) return formatBuildPlan(await planBuild(kind, name), approved);
			if (approved)
				return { mode: 'design', status: 'review', generation: 'skipped', costUsd: 0, ...approved };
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
