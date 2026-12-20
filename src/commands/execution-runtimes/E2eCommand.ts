import { ExpectedCliError } from '../../core/errors';
import { resolve } from 'node:path';
import type { Command } from 'commander';
import { loadE2eConfigFile, runBudgetCli, runGateCli } from '../../../packages/e2e-gate/src';
import { reapE2eContainers } from './e2e-runner/e2eContainerRunner';

/** Registers the `harness e2e` command family (run, validate, gate, budget, reap). */
export class E2eCommand {
	register(program: Command): void {
		const e2e = program
			.command('e2e')
			.description('Run containerized E2E suites with network shaping and budget gates.');

		this.registerRun(e2e);
		this.registerValidate(e2e);
		this.registerGate(e2e);
		this.registerBudget(e2e);
		this.registerReap(e2e);
	}

	private registerRun(e2e: Command): void {
		e2e
			.command('run')
			.description('Run a configured E2E suite from harness.tester.json.')
			.requiredOption('--suite <name>', 'Suite name declared in harness.tester.json')
			.option('--config <path>', 'Path to harness.tester.json', 'harness.tester.json')
			.option(
				'--profile <profile>',
				'Network profile override (good-lte|bad-lte|3g|flaky|offline|dead-zone)'
			)
			.option('--seed <seed>', 'Deterministic PRNG seed override')
			.option('--budget-mode <mode>', 'Budget gate mode override (warn|fail)')
			.option('--target <target>', 'Allowed target override (local|dev|staging)')
			.option('--artifacts <dir>', 'Host artifacts output directory')
			.option('--task-id <id>', 'Owner label for container hygiene')
			.option('--dry-run', 'Validate config and print docker command without starting container')
			.action(async (opts) => {
				const { runTestFactoryE2e } =
					await import('../../../scripts/shared-checks/e2eContainerPlan');
				process.exitCode = await runTestFactoryE2e(
					'module',
					{ suite: opts.suite, profile: opts.profile, seed: opts.seed, dryRun: opts.dryRun },
					{
						configPath: opts.config,
						budgetMode: opts.budgetMode,
						target: opts.target,
						artifactsDir: opts.artifacts,
						taskId: opts.taskId
					}
				);
			});
	}

	private registerValidate(e2e: Command): void {
		e2e
			.command('validate')
			.description('Validate harness.tester.json without running any containers.')
			.option('--config <path>', 'Path to harness.tester.json', 'harness.tester.json')
			.action(async (opts: { config: string }) => {
				const config = await loadE2eConfigFile(resolve(process.cwd(), opts.config));
				console.log(
					`Valid harness.tester.json (image=${config.image}, suites=${Object.keys(config.suites).join(',')})`
				);
			});
	}

	private registerGate(e2e: Command): void {
		e2e
			.command('gate')
			.description('Start the standalone E2E network shaping gate.')
			.allowUnknownOption(true)
			.action(async (_opts, cmd: Command) => {
				await runGateCli(cmd.args);
			});
	}

	private registerBudget(e2e: Command): void {
		e2e
			.command('budget')
			.description('Evaluate E2E byte and time budgets against perf baselines.')
			.allowUnknownOption(true)
			.action(async (_opts, cmd: Command) => {
				process.exitCode = await runBudgetCli(cmd.args);
			});
	}

	private registerReap(e2e: Command): void {
		e2e
			.command('reap')
			.description('Remove leftover Harness E2E containers.')
			.option('--owner <id>', 'Only reap containers matching harness.e2e.owner=<id>')
			.action(async (opts: { owner?: string }) => {
				const removed = await reapE2eContainers(opts.owner);
				console.log(`Reaped ${removed.length} container(s).`);
			});
	}
}

export function registerSharedTests(test: Command) {
	test
		.command('checks')
		.description('Submit selected checks or a full --release to the shared test queue.')
		.allowUnknownOption()
		.allowExcessArguments()
		.action(async (_options, command: Command) => {
			const { runSharedChecks } = await import('../../../scripts/shared-checks');
			process.exitCode = await runSharedChecks(undefined, command.args);
		});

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
