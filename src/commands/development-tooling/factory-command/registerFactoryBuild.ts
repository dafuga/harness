// @harness-uid u_kw7hf3onif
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
import { assembleTasksApi, isTasksApiFactory } from './tasksApiAssembly';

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

/** Registers `harness build factory <name>`. */
export function registerFactoryBuild(build: Command): void {
	configureFactoryBuild(build.command('factory <name>'));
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
		.option('--resume', 'Reuse already-built steps in --out that pass every judge row right now.')
		.option('--json', 'Print the complete build receipt as JSON.')
		.action(async (name: string, options: FactoryBuildCliOptions & { render?: boolean }) =>
			runBuildCommand(name, options)
		);
}

async function runBuildCommand(
	name: string,
	options: FactoryBuildCliOptions & { render?: boolean }
) {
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
	const tasksApi =
		options.assembleTasksApi &&
		(receipt.status !== 'complete' || receipt.mode !== 'LIVE' || options.out)
			? {
					status: 'blocked',
					files: [],
					reason: 'Tasks assembly requires a complete live build at the registered output path.'
				}
			: await tasksApiResult(name, options.assembleTasksApi);
	if (tasksApi?.status === 'blocked' || receipt.status === 'failed') process.exitCode = 1;
	if (options.json)
		console.log(JSON.stringify({ ...receipt, ...(tasksApi ? { tasksApi } : {}) }, null, 2));
	else {
		printBuild(receipt);
		if (tasksApi) console.log(JSON.stringify({ tasksApi }, null, 2));
	}
}

async function tasksApiResult(name: string, requested?: boolean) {
	if (!requested) return undefined;
	if (isTasksApiFactory(name)) return assembleTasksApi(process.cwd());
	return {
		status: 'blocked' as const,
		files: [],
		reason: '--assemble-tasks-api requires a Tasks operation factory.'
	};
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
