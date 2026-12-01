// @harness-uid u_qfiyopvouv
import { realpath } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { bindCases } from './contract-tester/bindCases';
import { suiteSchema } from './contract-tester/caseSchema';
import { runNodeWorker } from './contract-tester/nodeWorker';
import { runSuite } from './contract-tester/runSuite';
import type { Options } from './contract-tester.types';

const USAGE =
	'Usage: bun scripts/contract-tester.ts --experimental <cases.json> [--workers N] [--repeat N] [--node-only] or --experimental --shadow <tasksDir> [--units <file|csv>] [--format json|table] [--require-all] or --experimental --coverage <inventory.tsv>';

export function parse(args: string[]) {
	return parseArgs({
		args,
		allowPositionals: true,
		options: {
			experimental: { type: 'boolean' },
			'internal-node-worker': { type: 'boolean' },
			'internal-call-worker': { type: 'boolean' },
			'node-only': { type: 'boolean' },
			coverage: { type: 'string' },
			shadow: { type: 'string' },
			'require-all': { type: 'boolean' },
			'capture-states': { type: 'string' },
			'allow-skipped': { type: 'boolean' },
			out: { type: 'string' },
			themes: { type: 'string' },
			units: { type: 'string' },
			format: { type: 'string', default: 'json' },
			screenshots: { type: 'string' },
			workers: { type: 'string', default: '2' },
			repeat: { type: 'string', default: '1' }
		}
	});
}

/** Runs this process as one of the tester's own child workers; false when it is not one. */
async function runWorker(values: Options): Promise<boolean> {
	if (values['internal-node-worker']) await runNodeWorker();
	else if (values['internal-call-worker'])
		await (await import('./contract-tester/callRowWorker')).runCallWorker();
	else return false;
	return true;
}

async function runCapture(root: string, tasks: string, values: Options): Promise<number> {
	if (!values.out) throw new Error('--capture-states requires --out <dir>.');
	const { captureContractStates, captureExitCode } =
		await import('./contract-tester/captureStates');
	const { parseUnitFilter } = await import('./contract-tester/shadowRouter');
	const themeList = values.themes
		?.split(',')
		.map((p) => p.trim())
		.filter((p): p is 'light' | 'dark' => p === 'light' || p === 'dark');
	const summaries = await captureContractStates(root, tasks, values.out, {
		unitIds: parseUnitFilter(values.units),
		themes: themeList?.length ? themeList : undefined
	});
	console.log(JSON.stringify(summaries, null, 2));
	return captureExitCode(summaries, { allowSkipped: values['allow-skipped'] });
}

async function runShadow(root: string, tasksDir: string, values: Options): Promise<number> {
	const { runShadowCommand } = await import('./contract-tester/shadowCommand');
	return runShadowCommand(root, {
		tasksDir,
		units: values.units,
		format: values.format,
		screenshots: values.screenshots,
		requireAll: values['require-all']
	});
}

async function runCases(root: string, file: string, values: Options): Promise<number> {
	const started = performance.now();
	const suite = suiteSchema.parse(await Bun.file(file).json());
	const modules = await bindCases(root, suite);
	const options = {
		workers: count(values.workers, 8),
		repeat: count(values.repeat, 20),
		nodeOnly: values['node-only'] ?? false
	};
	const results = await runSuite(root, modules, import.meta.path, options);
	return reportResults(results, {
		started,
		workers: options.workers,
		uniqueModules: modules.length
	});
}

export async function runContractTester(args: string[]): Promise<number> {
	const { values, positionals } = parse(args);
	if (!values.experimental) throw new Error(USAGE);
	if (await runWorker(values)) return 0;
	const root = await realpath(process.cwd());
	if (values['capture-states']) return runCapture(root, values['capture-states'], values);
	if (values.shadow) return runShadow(root, values.shadow, values);
	if (values.coverage) {
		if (positionals.length) throw new Error('Coverage mode only accepts an inventory TSV.');
		const { estimateCoverage } = await import('./contract-tester/coverage');
		console.log(JSON.stringify(await estimateCoverage(root, values.coverage), null, 2));
		return 0;
	}
	if (positionals.length !== 1) throw new Error('Supply exactly one case suite JSON file.');
	return runCases(root, positionals[0], values);
}

function reportResults(
	results: Awaited<ReturnType<typeof runSuite>>,
	{ started, workers, uniqueModules }: { started: number; workers: number; uniqueModules: number }
): number {
	const cases = results.flatMap((module) => module.cases);
	const counts = { pass: 0, fail: 0, invalid: 0, skipped: 0, timeout: 0 };
	for (const result of cases) counts[result.status]++;
	const memory = process.memoryUsage();
	console.log(
		JSON.stringify(
			{
				schemaVersion: 1,
				mode: 'MOCK external boundaries',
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
 * A finished run leaves at once, after its output is written. A handle left open by a tool it
 * used (the esbuild service of a closed Vite server) must not keep the process, and whoever
 * waits for it, until that caller's own time limit.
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
