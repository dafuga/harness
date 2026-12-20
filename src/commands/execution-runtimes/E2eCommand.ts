import { resolve } from 'node:path';
import type { Command } from 'commander';
import {
	loadE2eConfigFile,
	runBudgetCli,
	runGateCli,
	type E2eBudgetMode,
	type E2eProfileName,
	type E2eTargetName
} from '../../../packages/e2e-gate/src';
import { reapE2eContainers, runE2eContainerSuite } from './e2e-runner/e2eContainerRunner';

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
				const result = await runE2eContainerSuite({
					suite: opts.suite,
					configPath: opts.config,
					profile: opts.profile as E2eProfileName | undefined,
					seed: opts.seed ? Number(opts.seed) : undefined,
					budgetMode: opts.budgetMode as E2eBudgetMode | undefined,
					target: opts.target as E2eTargetName | undefined,
					artifactsDir: opts.artifacts,
					taskId: opts.taskId,
					dryRun: Boolean(opts.dryRun)
				});
				if (opts.dryRun) console.log(JSON.stringify(result, null, 2));
				process.exitCode = result.exitCode;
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
