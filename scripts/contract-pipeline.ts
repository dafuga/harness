// @harness-uid u_h2cj5iwl23
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { featureSchema } from '../src/repositories/agents-providers/module-task-repository/taskSchemas';
import { liveAdapters } from './contract-pipeline/liveAdapters';
import { loadScope } from './contract-pipeline/loadScope';
import { runPipeline } from './contract-pipeline/runPipeline';

const usage =
	'Usage: bun scripts/contract-pipeline.ts --item <tracker-id> --feature <id> --goal <text> --out <new-directory> --budget-usd <amount> [--parallel <n>] [--from-scratch] <unit-id>...';

async function main() {
	const { values, positionals } = parseArgs({
		allowPositionals: true,
		options: {
			item: { type: 'string' },
			feature: { type: 'string' },
			goal: { type: 'string' },
			out: { type: 'string' },
			'budget-usd': { type: 'string' },
			parallel: { type: 'string', default: '8' },
			'from-scratch': { type: 'boolean' },
			help: { type: 'boolean' }
		}
	});
	if (values.help) return console.log(usage);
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
	const feature = featureSchema.parse({ id: values.feature, goal: values.goal, tldr: values.goal });
	if (feature.id.length > 146) throw new Error('--feature must be at most 146 characters.');
	const controller = new AbortController();
	const stop = () => controller.abort(new Error('Contract pipeline interrupted.'));
	process.once('SIGINT', stop);
	process.once('SIGTERM', stop);
	try {
		const cwd = process.cwd();
		const scope = await loadScope(cwd, positionals);
		const out = resolve(values.out);
		await runPipeline(
			{ ...scope, fromScratch: values['from-scratch'] },
			{ out, item, feature, parallel, budget, signal: controller.signal },
			liveAdapters(cwd)
		);
		console.log('Reviewed module tasks: ' + out + '/tasks');
	} finally {
		process.removeListener('SIGINT', stop);
		process.removeListener('SIGTERM', stop);
	}
}

if (import.meta.main) {
	main().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Contract pipeline failed.');
		process.exitCode = 1;
	});
}
