// @harness-uid u_kw7hf3onif
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { ExpectedCliError } from '../../core/errors';
import { assertOfflineEnvironment } from './build-command/buildStages';
import { replayJudgeBuiltFactory } from './factory-command/factoryBuildReplayJudge';
import { builtinFactoryRoot } from './factory-command/factoryRunLoad';
import { runFactory } from './factory-command/factoryRunRunner';
import { runUiModuleTests, uiTestChild } from './factory-command/factoryRunUiModuleTests';
import { registerPrototypePlan } from '../planning-collaboration/design-command/prototypeCommand';
import { runUiCommand } from './factory-command/uiCommandFactory';
import { collect, readJsonFile } from './factory-command/registerFactoryRun';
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
		this.registerTest(build);
	}

	registerTest(program: Command) { registerOfflineTests(program, (result) => this.print(result)); }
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
			const target = this.uiTarget(command, kind, mode);
			if (kind === 'ui')
				target.addOption(
					new Option('--kind <kind>', 'UI target kind.').choices(['page', 'component', 'feature'])
				);
			if (mode === 'design' || mode === 'build')
				target.option(
					'--hub-build <commit>',
					'Require a Hub design snapshot from this build commit.'
				);
			if (mode === 'build')
				target
					.option('--verbose')
					.option('--video')
					.addOption(new Option('--design-tier <tier>').choices(['variant', 'page', 'core']))
					.addOption(new Option('--plan').conflicts(['design', 'dryRun']))
					.addOption(new Option('--design').conflicts(['plan', 'dryRun']))
					.option('--budget <file>', 'Performance budget JSON file.')
					.option('--benchmark-history <file>', 'Validated E2E history v1 JSONL file.')
					.option('--dry-run', 'Preview the inventory without starting a factory.');
			target.action(async (name: string, options: BuildOptions) => {
				if (kind !== 'ui') printLegacyUiAliasHint(mode, kind);
				const targetKind = kind === 'ui' ? (options.kind ?? 'page') : kind;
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
			.option('--no-publish', 'Keep UI factory Git changes local.')
			.option('--manifest <path>', 'Path to the approved design manifest.')
			.option('--shared-only', 'Plan only shared parts.')
			.option('--parts <part...>', 'Named parts to build.')
			.option('--target <target>', 'Build target.')
			.option('--mode <mode>', 'Build mode.');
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

function registerOfflineTests(program: Command, print: (result: object) => void) {
	const test = program.command('test').description('Shared E2E and offline tests.');
	registerSharedTests(test);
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
					costUsd: 0,
					status: result.passed ? 'passed' : 'failed'
				});
			} else print(await testUiBundle(kind, name, readJsonFile(options.inputs), options.out));
		});
	}
}

function printLegacyUiAliasHint(
	mode: 'design' | 'plan' | 'build',
	kind: 'component' | 'page' | 'feature'
) {
	const suffix = kind === 'page' ? '' : ` --kind ${kind}`;
	console.error(
		`Hint: \`harness ${mode} ${kind} <name>\` is an alias for \`harness ${mode} ui <name>${suffix}\`.`
	);
}

function registerSharedTests(test: Command) {
	test
		.command('e2e <kind>')
		.description('Test a module, page, component or factory.')
		.option('--suite <name>', 'Suite from harness.tester.json')
		.option('--cases <file>', 'Reviewed contract-tester cases')
		.option('--focus <selector>', 'Workspace Playwright spec or reviewed config selector')
		.option('--profile <name>', 'Network profile')
		.option('--seed <integer>', 'Network seed')
		.option('--dry-run', 'Inspect the target and eligible hosts without executing tests')
		.action(async (kind: string, options) => {
			const { runTestFactoryE2e } = await import('../../../scripts/shared-checks/e2eContainerPlan');
			process.exitCode = await runTestFactoryE2e(kind, options);
		});
	test
		.command('gate')
		.description('Run TestFactory gates.')
		.allowUnknownOption()
		.allowExcessArguments()
		.action(async (_options, command: Command) => {
			const { runTestGateCli } = await import('../../../scripts/check-test-factory');
			if (!command.args.includes('--mode'))
				throw new ExpectedCliError('Specify --mode mock, live or both.');
			process.exitCode = await runTestGateCli(command.args);
		});
}
