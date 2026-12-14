// @harness-uid u_kw7hf3onif
import { runUiCommand } from './factory-command/uiCommandFactory';
import { collect } from './factory-command/registerFactoryRun';
import { Option, type Command } from 'commander';
import { readBuildAction } from './factory-command/uiBuildReceipt';

import { previewBuild } from './build-command/previewBuild';

import type { BuildOptions } from './build-command/buildStages.types';
import { readBuiltFactoriesCount } from './factory-command/factoryBuildStatus';
import { registerFactoryBuild } from './factory-command/registerFactoryBuild';
import { registerFactoryRun } from './factory-command/registerFactoryRun';
import { registerFactoryPlan } from './factory-command/registerFactoryPlan';

export class BuildCommand {
	register(program: Command) {
		const build = program
			.command('build')
			.description('Design, review and build a page, component or feature.');
		this.registerMode(build, 'build');
		registerFactoryBuild(build);
		this.registerActions(build);
	}

	private registerActions(build: Command) {
		registerFactoryRun(build);
		for (const action of ['status', 'continue', 'cancel']) {
			const step = build.command(action + ' <item>').option('--mock', 'Use the offline tracker.');
			if (action === 'status') step.option('--json', 'Print the build receipt as JSON.');
			step.action(async (item: string, options: { mock?: boolean }) => {
				const result = readBuildAction(action, item, this.offline(options));
				if (action === 'status' && typeof result === 'object' && result !== null) {
					return this.print({
						...result,
						factoriesBuilt: readBuiltFactoriesCount(process.cwd())
					});
				}
				return this.print(result);
			});
		}
	}

	private offline(options: BuildOptions) {
		return options.mock === true || process.env.HARNESS_BUILD_MOCK === '1';
	}

	registerPlan(program: Command) {
		const plan = program
			.command('plan')
			.description('Plan a page, component, feature or factory from its approved designs.');
		this.registerMode(plan, 'plan');
		registerFactoryPlan(plan);
	}

	registerMode(command: Command, mode: 'design' | 'plan' | 'build') {
		for (const kind of ['ui', 'component', 'page', 'feature'] as const) {
			const target = this.uiTarget(command, kind, mode);
			if (mode === 'build')
				target
					.option('--verbose')
					.option('--video')
					.addOption(new Option('--design-tier <tier>').choices(['variant', 'page', 'core']))
					.addOption(new Option('--plan').conflicts(['design', 'dryRun']))
					.addOption(new Option('--design').conflicts(['plan', 'dryRun']))
					.option('--dry-run', 'Preview the inventory without starting a factory.');
			target.action(async (name: string, options: BuildOptions) => {
				const targetKind = kind === 'ui' ? 'page' : kind;
				const flags = mode === 'build' ? options : { ...options, [mode]: true };
				this.print(
					flags.dryRun
						? await previewBuild(targetKind, name, flags)
						: await runUiCommand(targetKind, name, flags)
				);
			});
		}
	}

	private uiTarget(command: Command, kind: string, mode: string) {
		return command
			.command(kind + ' <name>')
			.description('Run the UI ' + mode + ' factory.')
			.option('--json', 'Print the full receipt.')
			.option('--mock', 'Use offline factory adapters.')
			.option('--out <dir>', 'Folder for factory receipts and outputs.')
			.option('--input <key=value>', 'Extra factory input (repeatable).', collect)
			.option('--inputs <file>', 'JSON factory inputs.')
			.option('--fixture <file>', 'Offline step replies.')
			.option('--flow <name>', 'Named factory flow.')
			.option('--item <id>', 'Tracker item.')
			.option('--budget-usd <amount>', 'Maximum model spend.')
			.option('--model <model>', 'Pin the model.')
			.option('--max-model <model>', 'Cap the model ladder.')
			.option('--goal <text>', 'Brief.')
			.option('--from <item>', 'Use an existing request.')
			.option('--canvas <name>', 'Design canvas.')
			.option('--publish', 'Push the published design or plan to the remote.')
			.option('--no-publish', 'Skip publishing (default for design and plan).')
			.option('--manifest <path>', 'Path to the approved design manifest.')
			.option('--shared-only', 'Plan only shared parts.')
			.option('--parts <part...>', 'Named parts to build.')
			.option('--target <target>', 'Build target.')
			.option('--mode <mode>', 'Build mode.')
			.option('--findings-file <path>', 'Coordinator requirements/findings file injected into round 1 code-part and review/judge.')
			.option('--build-host <host>', 'Run the UI build on a remote build host via tracker host-work ssh.')
			.option('--commit <full-hash>', 'Explicit full 40/64-char commit hash for --build-host.')
			.option('--model-reason <reason>', 'Reason for choosing a non-Ember model.')
			.option('--base <dir>', 'Base attempt folder (e.g. rejected/5) for --build-host.')
			.option('--smoke', 'With --build-host: run the real flow up to right before the first model call (0 model calls).');
	}
	private print(result: object | string) {
		if (typeof result === 'string') console.log(result);
		else {
			console.log(JSON.stringify(result, null, 2));
			if ('status' in result && result.status === 'blocked') process.exitCode = 1;
		}
	}
}
