// @harness-uid u_h2cj5iwl23
import { writePipelineCosts } from './contract-pipeline/pipelineCosts';
import { readFile } from 'node:fs/promises';
import { z } from 'zod';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { GitAdapter } from '../src/adapters/git-source-history/GitAdapter';
import { loadCompletionConfig } from '../src/services/agents-providers/completion-hooks/completionConfig';
import { featureSchema } from '../src/repositories/agents-providers/module-task-repository/taskSchemas';
import { liveAdapters } from './contract-pipeline/liveAdapters';
import { loadScope, loadVerificationFiles } from './contract-pipeline/loadScope';
import type { WriterEffort } from './contract-pipeline/pipeline.types';
import { runContractsDigestCommand } from './contract-pipeline/contractsDigest';
import { runOpusReviewCommand } from './contract-pipeline/opusReviewCli';
import { runOpusReviewGate } from './contract-pipeline/opusReviewGate';
import { assertOpusApproval } from './contract-pipeline/opusApproval';
import { runCompactBuildCommand } from './contract-pipeline/compactBuild';
import { runPipeline } from './contract-pipeline/runPipeline';

const usage =
	'Usage: bun scripts/contract-pipeline.ts [digest <out> | review <out>] | --item <tracker-id> --feature <id> --goal <text> --out <new-directory> --budget-usd <amount> [--parallel <n>] [--from-scratch] [--verification-map <file>] [--build-workers <n>] [--max-review-rounds <n>] [--writer-effort low|medium] [--compare-writer-effort] [--verification-timing <file>] <unit-id>...';

function pipelineArguments(argv: string[]) {
	const { values, positionals } = parseArgs({
		args: argv,
		allowPositionals: true,
		options: {
			item: { type: 'string' },
			feature: { type: 'string' },
			goal: { type: 'string' },
			out: { type: 'string' },
			'budget-usd': { type: 'string' },
			parallel: { type: 'string', default: '8' },
			'from-scratch': { type: 'boolean' },
			'verification-map': { type: 'string' },
			'build-workers': { type: 'string' },
			'max-review-rounds': { type: 'string', default: '3' },
			'writer-effort': { type: 'string', default: 'low' },
			'compare-writer-effort': { type: 'boolean' },
			'verification-timing': { type: 'string' },
			help: { type: 'boolean' }
		}
	});
	if (values.help) return;
	const item = values.item ?? '';
	const budget = Number(values['budget-usd']);
	const parallel = Number(values.parallel);
	if (!values.out || !/^[a-z0-9]{6,10}$/.test(item) || !Number.isFinite(budget) || budget <= 0)
		throw new Error(usage);
	if (!Number.isInteger(parallel) || parallel < 1 || parallel > 32)
		throw new Error('--parallel must be an integer from 1 to 32.');
	if (
		!positionals.length ||
		positionals.length > 100 ||
		positionals.length !== new Set(positionals).size
	)
		throw new Error('Specify 1 to 100 distinct registered unit IDs.');
	const buildWorkers =
		values['build-workers'] === undefined ? undefined : Number(values['build-workers']);
	if (
		buildWorkers !== undefined &&
		(!Number.isInteger(buildWorkers) ||
			buildWorkers < 1 ||
			buildWorkers > 100 ||
			!values['verification-map'])
	)
		throw new Error('--build-workers requires 1–100 workers and --verification-map.');
	const writerEffort = values['writer-effort'];
	if (writerEffort !== 'low' && writerEffort !== 'medium')
		throw new Error('--writer-effort must be low or medium.');
	const feature = featureSchema.parse({ id: values.feature, goal: values.goal, tldr: values.goal });
	if (feature.id.length > 146) throw new Error('--feature must be at most 146 characters.');
	return {
		values,
		positionals,
		item,
		budget,
		parallel,
		feature,
		buildWorkers,
		writerEffort: writerEffort as WriterEffort,
		out: resolve(values.out)
	};
}

export async function runContractPipelineCommand(
	argv: string[] = process.argv.slice(2)
): Promise<void> {
	if (argv[0] === 'digest') return runContractsDigestCommand(argv.slice(1));
	if (argv[0] === 'review') return runOpusReviewCommand(argv.slice(1));
	const args = pipelineArguments(argv);
	if (!args) return console.log(usage);
	const { values, positionals, item, budget, parallel, feature, buildWorkers, writerEffort, out } =
		args;
	const maxReviewRounds = Number(values['max-review-rounds'] ?? '3');
	const controller = new AbortController();
	const stop = () => controller.abort(new Error('Contract pipeline interrupted.'));
	process.once('SIGINT', stop);
	process.once('SIGTERM', stop);
	try {
		const cwd = process.cwd();
		const scope = await loadScope(cwd, positionals);
		const verificationFiles = values['verification-map']
			? await loadVerificationFiles(cwd, scope, values['verification-map'])
			: undefined;
		const verificationCommand =
			buildWorkers && verificationFiles
				? (await loadCompletionConfig(new GitAdapter(cwd), scope.revision)).moduleVerification
				: undefined;
		const signal = controller.signal;
		const timing = values['verification-timing'];
		const writerPriority = timing
			? z
					.record(z.string(), z.number().nonnegative())
					.parse(JSON.parse(await readFile(timing, 'utf8')))
			: undefined;
		await runPipeline(
			{ ...scope, fromScratch: values['from-scratch'] },
			{
				out,
				item,
				feature,
				parallel,
				budget,
				verificationFiles,
				verificationCommand,
				signal,
				writerEffort,
				compareWriterEffort: values['compare-writer-effort'],
				writerPriority
			},
			liveAdapters(cwd)
		);
		if (buildWorkers !== undefined) {
			await runOpusReviewGate(out, {
				root: cwd,
				maxRounds: maxReviewRounds,
				budgetUsd: budget,
				parallel,
				signal
			});
			await assertOpusApproval(out);
			await runCompactBuildCommand([out, String(buildWorkers)]);
		}
		console.log('Reviewed module tasks: ' + out + '/tasks');
	} finally {
		process.removeListener('SIGINT', stop);
		process.removeListener('SIGTERM', stop);
		await writePipelineCosts(out).catch(() =>
			console.error('Unable to write pipeline cost receipts.')
		);
	}
}

if (import.meta.main) {
	runContractPipelineCommand().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Contract pipeline failed.');
		process.exitCode = 1;
	});
}
