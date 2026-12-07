// @harness-uid u_kw7hf3onif
import { planTarget, designTarget } from './build-command/designPlanModes';
import { designPage, registerDesignPages } from './build-command/designPageCommand';
import { Option, type Command } from 'commander';
import { ExpectedCliError } from '../../core/errors';
import { startLiveBuild, manageLiveBuild } from './build-command/liveBuild';
import { registerSharedList } from './build-command/componentRegistryLive';

import { registerAdopt } from './build-command/buildAdoptCommand';
import { registerEyeReview } from './build-command/eyeRejudgeCommand';
import { previewBuild } from './build-command/previewBuild';
import { pageStatusReport } from './build-command/page-status/readPageStatus';
import { manageBuild, startBuild } from './build-command/mockBuild';
import type { BuildKind, BuildOptions } from './build-command/buildStages.types';
import { buildMockName, buildMockSwitch } from '../../utils/agents-providers/buildMockSwitch';

const mockHelp = {
	design: 'Use the offline fixture adapters; no model is called.',
	plan: 'Replay recorded model replies (--replies, else the newest committed run); no model is called.'
};

/** The one mock switch: once on, this process and its children refuse every paid model call. */
function mockOn(asked: boolean | undefined) {
	const on = buildMockSwitch(asked, process.env);
	if (on && process.env[buildMockName] !== '1') {
		process.env[buildMockName] = '1';
		console.error('MOCK mode: no model is called.');
	}
	return on;
}

/** Code-stage options for a page with a published plan. */
function codeOptions(command: Command) {
	return command
		.option('--model <id>', 'Model that writes the code (always claude-haiku-5-5:max).')
		.addOption(
			new Option('--intelligence <level>', 'Code model effort (always max).').choices(['max'])
		)
		.option('--eye-model <id>', 'Eye reviewer of failed parts (always claude-haiku-5-5:max).')
		.option('--target <path>', 'Route file to create when the page has none yet.')
		.option('--parts <names>', 'Build only these named parts from the plan, comma-separated.')
		.option('--concurrency <count>', 'Part tasks that run at once in a wave (default 12).')
		.option(
			'--reserve-usd <amount>',
			'Spend set aside for each code attempt before it starts (default 0.25).'
		);
}

/** `harness design page` alone draws a page that has no approved design. */
function pageDrawOptions(command: Command) {
	command
		.option('--model <id>', 'Drawing model (always haiku / claude-haiku-5-5:max).')
		.option('--redraw', 'Draw an approved page again, from its approved artboards.')
		.option(
			'--no-publish',
			'Draw and self-check locally without pushing a branch or posting artifacts.'
		)
		.option(
			'--shell-only',
			'Re-render the shared layout shell around existing page content without redrawing it.'
		)
		.option(
			'--reference <png>',
			'Picture to draw from; repeat for more.',
			(path: string, given: string[] = []) => [...given, path]
		);
}

function registerModeOptions(target: Command, mode: 'design' | 'plan') {
	if (mode === 'plan') {
		target
			.option('--shared-only', 'Mark the published plan against the shared list; no model.')
			.option('--replies <folder>', 'Recorded plan run whose model replies --mock replays.')
			.option('--target <path>', 'Route file of a page that has none yet: names its package.')
			.option('--from <item>', 'Use an existing plan review item.')
			.option('--feedback <text>', 'Review comments fed back into plan rework.')
			.option('--follow', 'Wait for a pinned Approve answer and start the build automatically.');
		return;
	}
	target
		.option('--goal <text>', 'Design request.')
		.option('--from <item>', 'Use an existing design request.')
		.option('--feedback <text>', 'Review comments fed back into design rework.')
		.option('--follow', 'Wait for pinned Approve answers and run plan then build automatically.');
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
		registerEyeReview(build);
		registerAdopt(build);
	}

	private registerActions(build: Command) {
		for (const action of ['status', 'continue', 'cancel']) {
			const argument = action === 'status' ? ' [item]' : ' <item>';
			const step = build.command(action + argument).option('--mock', 'Use the offline tracker.');
			if (action === 'status') step.option('--json', 'Print the build receipt as JSON.');
			if (action === 'continue')
				step
					.option('--mock-review <item>', 'Simulate approval for this offline item.')
					.option('--concurrency <count>', 'Part tasks that run at once in a wave.');
			step.action(
				async (
					item: string | undefined,
					options: { mock?: boolean; json?: boolean; mockReview?: string; concurrency?: string }
				) => {
					if (item === undefined) {
						mockOn(options.mock);
						return this.print(await pageStatusReport(process.cwd(), options.json));
					}
					if (mockOn(options.mock))
						return this.print(manageBuild(action, item, true, options.mockReview));
					if (options.mockReview) throw new ExpectedCliError('--mock-review requires mock mode.');
					return this.print(
						await manageLiveBuild(action, item, { concurrency: options.concurrency })
					);
				}
			);
		}
	}

	registerPlan(program: Command) {
		const plan = program
			.command('plan')
			.description('Plan a page, component or feature from its approved designs.');
		this.registerMode(plan, 'plan');
		registerSharedList(plan);
	}

	registerMode(command: Command, mode: 'design' | 'plan') {
		for (const kind of ['page', 'component', 'feature'] as const) {
			const target = command
				.command(kind + ' <name>')
				.option('--json', 'Print the complete receipt.')
				.option('--verbose', 'Include the run directory, model, routing and cost receipts.')
				.option('--budget-usd <amount>', 'Maximum model spend.')
				.option('--mock', mockHelp[mode]);
			registerModeOptions(target, mode);
			const draws = mode === 'design' && kind === 'page';
			if (draws) pageDrawOptions(target);
			target.action(async (name: string, options: BuildOptions) =>
				this.print(
					await (draws
						? designPage(name, { ...options, design: true, mock: mockOn(options.mock) })
						: this.start(kind, name, { ...options, [mode]: true }))
				)
			);
		}
		if (mode === 'design') registerDesignPages(command);
	}

	private async start(kind: BuildKind, name: string, options: BuildOptions) {
		const mock = mockOn(options.mock);
		if (options.plan) return planTarget(kind, name, { ...options, mock });
		if (mock) return startBuild(kind, name, options);
		if (options.design) {
			const result = await designTarget(kind, name, options);
			if (result) return result;
		}
		if (options.dryRun) return previewBuild(kind, name, options);
		return startLiveBuild(kind, name, options);
	}

	private print(
		result: Awaited<ReturnType<BuildCommand['start'] | typeof designPage | typeof manageLiveBuild>>
	) {
		if (typeof result === 'string') console.log(result);
		else {
			console.log(JSON.stringify(result, null, 2));
			if (shouldFailExit(result)) process.exitCode = 1;
		}
	}
}

function shouldFailExit(result: object) {
	if (!('status' in result)) return false;
	if (result.status === 'blocked') return true;
	if (result.status !== 'build-blocked' || !('taskBuild' in result)) return false;
	const parts = (result.taskBuild as { parts?: { stages: { cause?: string }[] }[] } | undefined)
		?.parts;
	return Boolean(parts?.some((part) => part.stages.at(-1)?.cause === 'auth'));
}
