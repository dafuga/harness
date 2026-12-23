import { parseArgs } from 'node:util';
import { ExpectedCliError } from '../../core/errors';
import { existsSync } from 'node:fs';
import { createServer } from 'node:net';
import { basename, resolve } from 'node:path';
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
	const units = async (args: string[]) => {
		const { runUnits } = await import('../../../scripts/shared-checks/checkUnits');
		process.exitCode = await runUnits(args);
	};
	test
		.argument('[page]', 'Test one locally built page. Omit to run affected units and built pages.')
		.option('--database <name>', 'Include sqlite, postgresql or both for Plans.')
		.option('--target <target>', 'Use engine for a built Hub page or HubPages.')
		.action(async (page: string | undefined, options: { database?: string; target?: string }) => {
			if (options.target && options.target !== 'engine')
				throw new ExpectedCliError('Unknown test target.');
			const engine = options.target === 'engine' || page === 'HubPages';
			if (engine && options.database)
				throw new ExpectedCliError('The Hub engine uses an isolated D1 database.');
			if (engine) {
				const { workspacePage } = await import('../../../scripts/pageFactorySpike');
				await workspacePage('test', page ?? 'HubPages');
				return;
			}
			if (!page && !options.database) {
				await units([]);
				if (process.exitCode || !existsSync('.cache/harness/rbscd6')) return;
				if (existsSync('.cache/harness/rbscd6/workspace/batch-receipt.json')) {
					const { workspacePage } = await import('../../../scripts/pageFactorySpike');
					await workspacePage('test', 'HubPages');
				}
			}
			const { testBuiltPages } = await import('../../../scripts/workflowSpike');
			await testBuiltPages(page, options.database);
		});
	test
		.command('units')
		.description('Run affected TestFactory units or manage the warm test pool.')
		.allowUnknownOption()
		.allowExcessArguments()
		.action((_options, command: Command) => units(command.args));
	test
		.command('workspace <name> [args...]')
		.description('Run an app workspace through TestFactory.')
		.action(runWorkspace);
	test
		.command('checks')
		.description('Alias for test units.')
		.allowUnknownOption()
		.allowExcessArguments()
		.action((_options, command: Command) => units(command.args));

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

// Resolve files through TestFactory so package scripts and the repository use the same registry.
async function workspaceUnits(workspace: string, args: string[]) {
	const { runSelection } = await import('../../../scripts/shared-checks/checkUnitRun');
	const { unitJobs } = await import('../../../scripts/shared-checks/checkUnitJobs');
	const { values, positionals } = parseArgs({
		args,
		options: { list: { type: 'boolean' }, against: { type: 'string' } },
		allowPositionals: true
	});
	const root = process.cwd();
	const prefix = 'packages/' + workspace + '/';
	const jobs = unitJobs(root, undefined, true).filter((job) => job.testFile?.startsWith(prefix));
	const units = jobs
		.filter(
			(job) => !positionals.length || positionals.includes(job.testFile!.slice(prefix.length))
		)
		.map((job) => job.id);
	if (!units.length || (positionals.length && units.length !== new Set(positionals).size))
		throw new ExpectedCliError('Expected registered test paths relative to packages/' + workspace);
	if (values.list) return console.log(JSON.stringify(units));
	const result = await runSelection(root, { units, against: values.against });
	console.log(JSON.stringify(result));
	process.exitCode = result.completed ? 0 : 1;
}

async function runWorkspace(name: string, args: string[]) {
	const cwd = process.cwd();
	const workspace = basename(cwd);
	if (
		![
			'reports-web',
			'reports-shell',
			'reports-picker',
			'reports-entities',
			'desktop-web',
			'desktop-electron',
			'hub-web',
			'hub-units'
		].includes(name) ||
		!name.startsWith(workspace + '-') ||
		basename(resolve(cwd, '..')) !== 'packages'
	)
		throw new ExpectedCliError('Unknown workspace suite.');
	const suite = workspace === 'reports' ? 'reports-web' : name;
	if (workspace !== 'reports' && name !== 'hub-units') await verifyPreviewPort(workspace);
	const { runTestFactoryE2e } = await import('../../../scripts/shared-checks/e2eContainerPlan');
	try {
		process.chdir(resolve(cwd, '../..'));
		if (name === 'hub-units') return await workspaceUnits(workspace, args);
		process.exitCode = await runTestFactoryE2e('module', { suite }, { workspace: { name, args } });
	} finally {
		process.chdir(cwd);
	}
}

async function verifyPreviewPort(workspace: string) {
	const key = 'HARNESS_' + workspace.toUpperCase() + '_TEST_PORT';
	const value = process.env[key];
	if (value === undefined) return;
	const port = Number(value);
	if (!/^\d+$/.test(value) || port < 1024 || port > 65535)
		throw new ExpectedCliError(key + ' must be a port from 1024 to 65535, not "' + value + '".');
	await new Promise<void>((ok, fail) => {
		const probe = createServer();
		probe.once('error', (error: Error & { code?: string }) =>
			fail(
				error.code === 'EADDRINUSE'
					? new ExpectedCliError('http://127.0.0.1:' + port + ' is already used')
					: error
			)
		);
		probe.listen(port, '127.0.0.1', () => probe.close((err) => (err ? fail(err) : ok())));
	});
}
