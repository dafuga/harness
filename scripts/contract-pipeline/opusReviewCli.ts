// @harness-uid u_h2cj5iwl23
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { runOpusReviewGate } from './opusReviewGate';
import type { WriterEffort } from './pipeline.types';

const usage =
	'Usage: bun scripts/contract-pipeline/opusReviewCli.ts <pipeline-output> [--max-rounds 3] [--opus-shards 1] [--budget-usd 5] [--parallel 4] [--effort low|medium]';

export async function runOpusReviewCommand(argv: string[] = process.argv.slice(2)): Promise<void> {
	const { values, positionals } = parseArgs({
		args: argv,
		allowPositionals: true,
		options: {
			'max-rounds': { type: 'string', default: '3' },
			'opus-shards': { type: 'string', default: '1' },
			'budget-usd': { type: 'string', default: '5' },
			parallel: { type: 'string', default: '4' },
			effort: { type: 'string', default: 'medium' },
			help: { type: 'boolean' }
		}
	});
	const directory = positionals[0];
	if (values.help || !directory) {
		console.log(usage);
		return;
	}
	const maxRounds = Number(values['max-rounds']);
	const opusShards = Number(values['opus-shards']);
	const budgetUsd = Number(values['budget-usd']);
	const parallel = Number(values.parallel);
	const effort = values.effort;
	if (!Number.isInteger(maxRounds) || maxRounds < 1 || maxRounds > 10)
		throw new Error('--max-rounds must be an integer from 1 to 10.');
	if (!Number.isInteger(opusShards) || opusShards < 1 || opusShards > 8)
		throw new Error('--opus-shards must be an integer from 1 to 8.');
	if (!Number.isFinite(budgetUsd) || budgetUsd <= 0)
		throw new Error('--budget-usd must be a positive number.');
	if (!Number.isInteger(parallel) || parallel < 1 || parallel > 32)
		throw new Error('--parallel must be an integer from 1 to 32.');
	if (effort !== 'low' && effort !== 'medium') throw new Error('--effort must be low or medium.');
	const controller = new AbortController();
	const stop = () => controller.abort(new Error('Opus review gate interrupted.'));
	process.once('SIGINT', stop);
	process.once('SIGTERM', stop);
	try {
		const record = await runOpusReviewGate(resolve(directory), {
			maxRounds,
			opusShards,
			budgetUsd,
			parallel,
			effort: effort as WriterEffort,
			signal: controller.signal
		});
		console.log(
			`Opus approved ${Object.keys(record.contractHashes).length} module(s) in ${record.rounds} round(s) (${(record.timing.durationMs / 1000).toFixed(1)}s, $${record.cost.totalUsd.toFixed(4)} review stage, included in timed target).`
		);
	} finally {
		process.removeListener('SIGINT', stop);
		process.removeListener('SIGTERM', stop);
	}
}

if (import.meta.main) {
	void runOpusReviewCommand().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Opus review gate failed.');
		process.exitCode = 1;
	});
}
