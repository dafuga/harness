// @harness-uid u_qfiyopvouv
import { createHash } from 'node:crypto';
import { realpath } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { bindCases } from './contract-tester/bindCases';
import { suiteSchema } from './contract-tester/caseSchema';
import { runNodeWorker } from './contract-tester/nodeWorker';
import { runSuite } from './contract-tester/runSuite';
import type { Options } from './contract-tester.types';

const USAGE =
	'Usage: bun scripts/contract-tester.ts --experimental <cases.json> [--workers N] [--repeat N]';

export function computeCaseFileHash(content: string | Uint8Array): string {
	return createHash('sha256').update(content).digest('hex');
}

export function parse(args: string[]) {
	return parseArgs({
		args,
		allowPositionals: true,
		options: {
			experimental: { type: 'boolean' },
			'internal-node-worker': { type: 'boolean' },
			workers: { type: 'string', default: '2' },
			repeat: { type: 'string', default: '1' }
		}
	});
}

async function runCases(root: string, file: string, values: Options): Promise<number> {
	const started = performance.now();
	const raw = await Bun.file(file).text();
	const judgeHash = computeCaseFileHash(raw);
	const suite = suiteSchema.parse(JSON.parse(raw));
	const modules = await bindCases(root, suite);
	const options = { workers: count(values.workers, 8), repeat: count(values.repeat, 20) };
	const results = await runSuite(root, modules, import.meta.path, options);
	return reportResults(results, {
		started,
		judgeHash,
		workers: options.workers,
		uniqueModules: modules.length
	});
}

export async function runContractTester(args: string[]): Promise<number> {
	const { values, positionals } = parse(args);
	if (!values.experimental) throw new Error(USAGE);
	if (values['internal-node-worker']) {
		await runNodeWorker();
		return 0;
	}
	if (positionals.length !== 1) throw new Error('Supply exactly one case suite JSON file.');
	return runCases(await realpath(process.cwd()), positionals[0], values);
}

function reportResults(
	results: Awaited<ReturnType<typeof runSuite>>,
	{
		started,
		judgeHash,
		workers,
		uniqueModules
	}: { started: number; judgeHash: string; workers: number; uniqueModules: number }
): number {
	const cases = results.flatMap((module) => module.cases);
	const counts = { pass: 0, fail: 0, invalid: 0, timeout: 0 };
	for (const result of cases) counts[result.status]++;
	const memory = process.memoryUsage();
	console.log(
		JSON.stringify(
			{
				schemaVersion: 1,
				mode: 'MOCK external boundaries',
				judgeHash,
				workers,
				uniqueModules,
				moduleJobs: results.length,
				elapsedMs: performance.now() - started,
				parentRssBytes: memory.rss,
				counts,
				results
			},
			null,
			2
		)
	);
	return counts.fail || counts.invalid || counts.timeout ? 1 : 0;
}

function count(raw: string, max: number): number {
	const value = Number(raw);
	if (!Number.isInteger(value) || value < 1 || value > max)
		throw new Error(`Expected an integer between 1 and ${max}.`);
	return value;
}

/**
 * A finished run leaves at once, after its output is written. A handle left open by a module
 * under test must not keep the process, and whoever waits for it, until that caller's own time
 * limit.
 */
function leave(code: number, worker: boolean): void {
	process.exitCode = code;
	if (!worker) process.stdout.write('', () => process.exit(code));
}

if (import.meta.main) {
	const args = process.argv.slice(2);
	const worker = args.some((arg) => arg.startsWith('--internal-'));
	try {
		leave(await runContractTester(args), worker);
	} catch (error) {
		console.error(String(error));
		leave(2, worker);
	}
}
