// @harness-uid u_kw7hf3onif
import { assembleProjectClient, isProjectClientFactory } from './projectClientAssembly';
import { assembleFeedbackApi } from './feedbackApiAssembly';
import { readFileSync, realpathSync } from 'node:fs';
import { join, sep } from 'node:path';
import { computeJudgeHash } from './factoryBuildJudge';
import { renderFactoryBuildSheet } from './factoryBuildSheet';
import type { FactoryBuildReceipt } from './factoryBuild.types';
import type { FactoryPlanReceipt } from './factoryPlan.types';
import { factoryCommandModel } from './registerFactoryRun';
import type { Command } from 'commander';
import type { FactoryBuildCliOptions } from './factoryBuild.types';
import { runFactoryBuild } from './factoryBuildRunner';
import { replayJudgeBuiltFactory } from './factoryBuildReplayJudge';
import { refreshLinkedBuiltFactory } from './factoryBuildRefreshLinked';
import { syncFactoryRegistryFromReceipts } from './factoryRegistrySync';
import { assembleTasksApi, isTasksApiFactory } from './tasksApiAssembly';
import { assembleOperationApi, isOperationApiFactory } from './operationApiAssembly';

async function renderExistingBuild(name: string, out?: string) {
	if (!out) throw new Error('Use --out with a directory containing the plan and build receipts.');
	const outDir = realpathSync(out);
	const root = realpathSync(process.cwd());
	if (!outDir.startsWith(root + sep)) throw new Error('Expected a directory inside the repo.');
	const run = JSON.parse(readFileSync(join(outDir, 'receipt.json'), 'utf8')) as FactoryBuildReceipt;
	const plan = JSON.parse(readFileSync(join(outDir, 'plan.json'), 'utf8')) as FactoryPlanReceipt;
	if (name !== plan.name || name !== run.name || computeJudgeHash(plan.parts) !== run.judgeHash)
		throw new Error('Build and plan mismatch.');
	const paths = await renderFactoryBuildSheet({
		root,
		outDir,
		factoryName: name,
		parts: plan.parts,
		run,
		png: true
	});
	console.log(JSON.stringify(paths));
}

/** Registers `harness build factory <name>` and `harness build sync-registry`. */
export function registerFactoryBuild(build: Command): void {
	configureFactoryBuild(build.command('factory <name>'));
	build
		.command('sync-registry')
		.description('Refresh harness.build.registry.json and output/built-factories/status.json from build receipts.')
		.option('--json', 'Print the sync summary as JSON.')
		.action((options: { json?: boolean }) => {
			const summary = syncFactoryRegistryFromReceipts(process.cwd());
			if (options.json) {
				console.log(JSON.stringify(summary, null, 2));
				return;
			}
			console.log(`Built (${summary.built.length}): ${summary.built.join(', ')}`);
			console.log(`Retired (${summary.retired.length}): ${summary.retired.join(', ')}`);
			console.log(`Code only (${summary.codeOnly.length}): ${summary.codeOnly.map((c) => `${c.name} (${c.reason})`).join(', ')}`);
			console.log(`No receipt (${summary.noReceipt.length}): ${summary.noReceipt.join(', ')}`);
		});
	build
		.command('judge <name>')
		.description('Replay the exact factory step judge on already-built/repaired steps without model calls.')
		.option('--out <dir>', 'Built factory output folder containing steps/<stepId>/<stepId>.ts.')
		.option('--plan <file>', 'Path to plan.json (default: output/build-plans/factories/<name>/plan.json).')
		.option('--design <file>', 'Path to factory.json (default: designs/factories/<name>/factory.json).')
		.option('--json', 'Print the structured judge replay result as JSON.')
		.action(async (name: string, options: { out?: string; plan?: string; design?: string; json?: boolean }) => {
			const result = await replayJudgeBuiltFactory(name, {
				root: process.cwd(),
				outDir: options.out,
				planPath: options.plan,
				designPath: options.design
			});
			if (!result.passed) process.exitCode = 1;
			if (options.json) {
				console.log(JSON.stringify(result, null, 2));
				return;
			}
			for (const p of result.parts) {
				console.log(`${p.stepId}: ${p.passed ? 'PASSED' : 'FAILED'}`);
				for (const v of p.verdicts) {
					console.log(`  [${v.passed ? 'PASS' : 'FAIL'}] ${v.rowId} (${v.lane}): ${v.reason}`);
				}
			}
		});
	build
		.command('refresh-linked <name>')
		.description('Deterministically re-plan canonical linked replies + samples into a distinct new dir and replay the judge (0 model calls, requires explicit new approval).')
		.requiredOption('--from <dir>', 'Existing built factory folder (preserved untouched).')
		.requiredOption('--plan <file>', 'Existing plan.json (preserved untouched).')
		.requiredOption('--out <dir>', 'Distinct new output folder for refreshed plan, samples, and copied step.')
		.option('--plan-out <file>', 'Distinct output path for refreshed plan.json (default: <out>/plan.json).')
		.option('--design <file>', 'Path to factory.json (default: designs/factories/<name>/factory.json).')
		.option('--json', 'Print the structured refresh + judge replay result as JSON.')
		.action(
			async (
				name: string,
				options: { from: string; plan: string; out: string; planOut?: string; design?: string; json?: boolean }
			) => {
				const result = await refreshLinkedBuiltFactory(name, {
					root: process.cwd(),
					fromDir: options.from,
					outDir: options.out,
					planPath: options.plan,
					planOutPath: options.planOut,
					designPath: options.design
				});
				if (!result.replay.passed) process.exitCode = 1;
				if (options.json) {
					console.log(JSON.stringify(result, null, 2));
					return;
				}
				console.log(`Refreshed ${result.name} -> ${result.outDir} (planSha256=${result.planSha256.slice(0, 12)}, requiresApproval=true)`);
				console.log(`Approve after commit: ${result.approvalCommand}`);
				for (const p of result.replay.parts) {
					console.log(`${p.stepId}: ${p.passed ? 'PASSED' : 'FAILED'}`);
					for (const v of p.verdicts) {
						console.log(`  [${v.passed ? 'PASS' : 'FAIL'}] ${v.rowId} (${v.lane}): ${v.reason}`);
					}
				}
			}
		);
}

function configureFactoryBuild(command: Command): void {
	command
		.description(
			'Build the approved factory plan in dependency waves, run each part on its test rows, then open a PR.'
		)
		.option('--budget-usd <amount>', 'Maximum spend in USD for the coding calls.')
		.option('--out <dir>', 'Output folder for built steps, judge rows and receipt.')
		.option('--no-publish', 'Complete and count the build locally without opening a PR.')
		.option('--parts <n>', 'Build only the first n parts in wave order; opens no PR.')
		.option('--model <model>', 'Use gpt-6-luna, gpt-6.1-terra:low or claude-haiku-5-5.')
		.option(
			'--max-model <model>',
			'Cap the AI model ladder at this model (or set HARNESS_FACTORY_MAX_MODEL).'
		)
		.option('--mock', 'Run offline with a fake model: 0 paid calls, prints the PR and opens none.')
		.option(
			'--render',
			'Render an existing build receipt and plan from --out without executing steps.'
		)
		.option(
			'--assemble-tasks-api',
			'Generate typed Tasks API routes and client after a Tasks operation build.'
		)
		.option(
			'--assemble-operation-api',
			'Generate typed owner-scoped GET route, D1 module, migration and client after a read operation build.'
		)
		.option('--resume', 'Reuse already-built steps in --out that pass every judge row right now.')
		.option('--from <step>', 'Step id to reopen from when used with --resume.')
		.option('--base <dir>', 'Rejected attempt folder (e.g. rejected/5) to use as starting code base when resuming code-part.')
		.option('--findings-file <path>', 'Coordinator review findings file injected verbatim into the first repair round when resuming.')
		.option('--json', 'Print the complete build receipt as JSON.')
		.action(
			async (
				name: string,
				options: FactoryBuildCliOptions & { render?: boolean; assembleOperationApi?: boolean }
			) => runBuildCommand(name, options)
		);
}

type BuildCommandOptions = FactoryBuildCliOptions & {
	render?: boolean;
	assembleOperationApi?: boolean;
};

async function runBuildCommand(name: string, options: BuildCommandOptions) {
	if (options.render) {
		await renderExistingBuild(name, options.out);
		return;
	}
	const receipt = await runFactoryBuild(name, {
		root: process.cwd(),
		budgetUsd: options.budgetUsd ? Number(options.budgetUsd) : undefined,
		outDir: options.out,
		parts: options.parts ? Number(options.parts) : undefined,
		model: factoryCommandModel(options),
		maxModel: options.maxModel,
		mock: options.mock,
		resume: options.resume,
		publish: options.publish,
		sheetPng: true
	});
	const tasksApi = await tasksApiResult(name, options, receipt);
	const operationApi = await operationApiResult(name, options, receipt);
	if (
		tasksApi?.status === 'blocked' ||
		operationApi?.status === 'blocked' ||
		receipt.status === 'failed'
	)
		process.exitCode = 1;
	printBuildOutput(receipt, tasksApi, operationApi, options.json);
}

async function tasksApiResult(
	name: string,
	options: FactoryBuildCliOptions,
	receipt: FactoryBuildReceipt
) {
	if (!options.assembleTasksApi) return undefined;
	if (receipt.status !== 'complete' || receipt.mode !== 'LIVE' || options.out) {
		return {
			status: 'blocked' as const,
			files: [],
			reason: 'Tasks assembly requires a complete live build at the registered output path.'
		};
	}
	if (isTasksApiFactory(name)) return assembleTasksApi(process.cwd());
	return {
		status: 'blocked' as const,
		files: [],
		reason: '--assemble-tasks-api requires a Tasks operation factory.'
	};
}

async function operationApiResult(
	name: string,
	options: BuildCommandOptions,
	receipt: FactoryBuildReceipt
) {
	if (!options.assembleOperationApi) return undefined;
	if (receipt.status !== 'complete' || receipt.mode !== 'LIVE' || options.out) {
		return {
			status: 'blocked' as const,
			files: [],
			reason: 'Operation API assembly requires a complete live build at the registered output path.'
		};
	}
	if (isProjectClientFactory(name)) return assembleProjectClient(process.cwd());
	if (name === 'SubmitFeedback') return assembleFeedbackApi(process.cwd());
	if (isOperationApiFactory(name)) return assembleOperationApi(process.cwd(), name);
	return {
		status: 'blocked' as const,
		files: [],
		reason: '--assemble-operation-api requires a supported dedicated read operation factory.'
	};
}

function printBuildOutput(
	receipt: FactoryBuildReceipt,
	tasksApi: Awaited<ReturnType<typeof tasksApiResult>>,
	operationApi: Awaited<ReturnType<typeof operationApiResult>>,
	asJson?: boolean
) {
	if (asJson) {
		console.log(
			JSON.stringify(
				{
					...receipt,
					...(tasksApi ? { tasksApi } : {}),
					...(operationApi ? { operationApi } : {})
				},
				null,
				2
			)
		);
		return;
	}
	printBuild(receipt);
	if (tasksApi) console.log(JSON.stringify({ tasksApi }, null, 2));
	if (operationApi) console.log(JSON.stringify({ operationApi }, null, 2));
}

function printBuild(receipt: FactoryBuildReceipt) {
	const labels = { complete: 'local build', partial: 'partial run', failed: 'build failed' };
	console.log(
		[
			`${receipt.name} (${receipt.mode}) — ${receipt.status}`,
			`Waves: ${receipt.waves.length} · Steps: ${receipt.steps.length} · Factories built: ${receipt.factoriesBuilt}`,
			`Judge hash: ${receipt.judgeHash}`,
			...receipt.steps
				.filter((s) => s.issue)
				.map((s) => `Tracker item for ${s.stepId}: ${s.issue?.id}`),
			receipt.pr
				? `PR ${receipt.pr.opened ? `opened: ${receipt.pr.url}` : `(not opened): ${receipt.pr.branch} — ${receipt.pr.title} — ${receipt.pr.files.length} files`}`
				: `PR: none (${labels[receipt.status]})`,
			`Build sheet: ${receipt.sheet.desktopPng ?? receipt.sheet.htmlPath}`,
			`Receipt: ${receipt.receiptPath}`
		].join('\n')
	);
}
