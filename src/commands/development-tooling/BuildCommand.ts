// @harness-uid u_kw7hf3onif
import { hostMemory } from '../../services/execution-runtimes/resource-queue-service/resource-monitor-service/host-resources-adapter/hostMemory';
import { registerAppBuild } from '../../utils/development-tooling/appBuild';
import { registerSharedTests } from '../execution-runtimes/E2eCommand';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ExpectedCliError } from '../../core/errors';
import { assertOfflineEnvironment } from './build-command/buildStages';
import { replayJudgeBuiltFactory } from './factory-command/factoryBuildReplayJudge';
import { builtinFactoryRoot } from './factory-command/factoryRunLoad';
import { runFactory } from './factory-command/factoryRunRunner';
import { runUiModuleTests, uiTestChild } from './factory-command/factoryRunUiModuleTests';
import { registerPrototypePlan } from '../planning-collaboration/design-command/prototypeCommand';
import { readJsonFile } from './factory-command/registerFactoryRun';
import { Option, type Command } from 'commander';
import { readBuildAction } from './factory-command/uiBuildReceipt';
import {
	addBuildOptions,
	createUiTarget,
	executeUiModeAction
} from './build-command/buildCommandOptions';
import type { BuildOptions } from './build-command/buildStages.types';
import { readBuiltFactoriesCount } from './factory-command/factoryBuildStatus';
import { registerFactoryBuild } from './factory-command/registerFactoryBuild';
import { registerFactoryRun } from './factory-command/registerFactoryRun';
import { registerFactoryPlan } from './factory-command/registerFactoryPlan';
export function registerServe(program: Command) {
	program
		.command('serve')
		.description('Keep the local Harness test pool and built Hub preview ready.')
		.action(async () => {
			const { runUnits } = await import('../../../scripts/shared-checks/checkUnits');
			process.exitCode = await runUnits(['--serve']);
		});
}

export class BuildCommand {
	register(program: Command) {
		const build = program
			.command('build')
			.description('Design, review and build a page, component or feature.');
		this.registerMode(build, 'build');
		registerFactoryBuild(build);
		registerAppBuild(build, hostMemory);
		this.registerActions(build);
		this.registerTest(build, false);
	}

	registerTest(program: Command, allowPage = true) {
		registerOfflineTests(program, (result) => this.print(result), allowPage);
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
		registerPrototypePlan(plan);
	}

	registerMode(command: Command, mode: 'design' | 'plan' | 'build') {
		for (const kind of ['ui', 'component', 'page', 'feature'] as const) {
			const target = createUiTarget(command, kind, mode);
			if (kind === 'ui')
				target.addOption(
					new Option('--kind <kind>', 'UI target kind.').choices(['page', 'component', 'feature'])
				);
			if (mode === 'design' || mode === 'build')
				target.option(
					'--hub-build <commit>',
					'Require a Hub design snapshot from this build commit.'
				);
			if (mode === 'build') addBuildOptions(target);
			target.action(async (name: string, options: BuildOptions) =>
				this.print(await executeUiModeAction(mode, kind, name, options))
			);
		}
	}

	private print(result: object | string) {
		if (typeof result === 'string') console.log(result);
		else {
			console.log(JSON.stringify(result, null, 2));
			if ('status' in result && result.status === 'blocked') process.exitCode = 1;
		}
	}
}

async function testUiBundle(
	kind: 'page' | 'component',
	targetPath: string,
	inputs: Record<string, unknown>,
	out?: string
) {
	const source = inputs['ui-part-code'];
	const request = { ...inputs, part: source };
	const tests = await runUiModuleTests(process.cwd(), request);
	const child = uiTestChild({
		...request,
		'module-test-result': tests,
		'landed-parts': { target: targetPath, paths: tests.paths, parts: tests.parts }
	});
	const receipt = await runFactory('TestFactory', {
		root: builtinFactoryRoot(),
		outDir: resolve(out ?? 'output/factory-runs/TestFactory/' + randomUUID()),
		flow: 'mock-test',
		mock: true,
		inputs: { ...child.inputs, kind, mode: 'mock', budgetUsd: 0 },
		outsideAdapter: child.outsideAdapter,
		testActions: child.testActions
	});
	if (receipt.status === 'failed') process.exitCode = 1;
	else if (!child.checked() || receipt.paidCalls !== 0 || receipt.costUsd !== 0)
		throw new ExpectedCliError('Missing offline module test evidence.');
	return { ...receipt, kind, targetPath };
}

function registerOfflineTests(program: Command, print: (result: object) => void, allowPage = true) {
	const test = program.command('test').description('Shared E2E and offline tests.');
	registerSharedTests(test, allowPage);
	for (const kind of ['page', 'component', 'factory'] as const) {
		const target = test
			.command(kind + (kind === 'factory' ? ' <name>' : ' <path>'))
			.option('--mock', 'Run offline (the only supported mode).')
			.option('--json', 'Print the full receipt as JSON.');
		if (kind !== 'factory')
			target
				.requiredOption(
					'--inputs <file>',
					'JSON with ui-part-code, prepared-targets and judge-rows.'
				)
				.option('--out <dir>', 'Test receipt directory.');
		target.action(async (name: string, options: { inputs?: string; out?: string }) => {
			assertOfflineEnvironment(process.env);
			if (kind === 'factory') {
				const result = await replayJudgeBuiltFactory(name, { root: process.cwd() });
				if (!result.passed) process.exitCode = 1;
				print({
					...result,
					kind,
					mode: 'mock',
					paidCalls: 0,
					costUsd: 0
				});
			} else print(await testUiBundle(kind, name, readJsonFile(options.inputs), options.out));
		});
	}
}
