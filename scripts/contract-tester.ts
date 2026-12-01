// @harness-uid u_qfiyopvouv
import { realpath } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import { bindCases } from './contract-tester/bindCases';
import { suiteSchema } from './contract-tester/caseSchema';
import { runNodeWorker } from './contract-tester/nodeWorker';
import { runSuite } from './contract-tester/runSuite';

export async function runContractTester(args: string[]): Promise<number> {
	const started = performance.now();
	const { values, positionals } = parseArgs({
		args,
		allowPositionals: true,
		options: {
			experimental: { type: 'boolean' },
			'internal-node-worker': { type: 'boolean' },
			'node-only': { type: 'boolean' },
			coverage: { type: 'string' },
			shadow: { type: 'string' },
			'capture-states': { type: 'string' },
			out: { type: 'string' },
			themes: { type: 'string' },
			units: { type: 'string' },
			format: { type: 'string', default: 'json' },
			screenshots: { type: 'string' },
			workers: { type: 'string', default: '2' },
			repeat: { type: 'string', default: '1' }
		}
	});
	if (!values.experimental)
		throw new Error(
			'Usage: bun scripts/contract-tester.ts --experimental <cases.json> [--workers N] [--repeat N] [--node-only] or --experimental --shadow <tasksDir> [--units <file|csv>] [--format json|table] or --experimental --coverage <inventory.tsv>'
		);
	if (values['internal-node-worker']) {
		await runNodeWorker();
		return 0;
	}
	const root = await realpath(process.cwd());
	if (values['capture-states']) {
		if (!values.out) throw new Error('--capture-states requires --out <dir>.');
		const { captureContractStates } = await import('./contract-tester/captureStates');
		const { parseUnitFilter } = await import('./contract-tester/shadowRouter');
		const themeList = values.themes
			?.split(',')
			.map((p) => p.trim())
			.filter((p): p is 'light' | 'dark' => p === 'light' || p === 'dark');
		const summaries = await captureContractStates(root, values['capture-states'], values.out, {
			unitIds: parseUnitFilter(values.units),
			themes: themeList?.length ? themeList : undefined
		});
		console.log(JSON.stringify(summaries, null, 2));
		return summaries.some((s) => s.failed.length > 0) ? 1 : 0;
	}
	if (values.shadow) {
		const { formatShadowTable, parseUnitFilter, runShadowRouter } =
			await import('./contract-tester/shadowRouter');
		const summaries = await runShadowRouter(root, values.shadow, parseUnitFilter(values.units), {
			screenshotsDir: values.screenshots
		});
		console.log(
			values.format === 'table' ? formatShadowTable(summaries) : JSON.stringify(summaries, null, 2)
		);
		const failed = summaries.some((s) => s.refused > 0 || s.contractDefect > 0 || s.timedOut > 0);
		return failed ? 1 : 0;
	}
	if (values.coverage) {
		if (positionals.length) throw new Error('Coverage mode only accepts an inventory TSV.');
		const { estimateCoverage } = await import('./contract-tester/coverage');
		console.log(JSON.stringify(await estimateCoverage(root, values.coverage), null, 2));
		return 0;
	}
	if (positionals.length !== 1) throw new Error('Supply exactly one case suite JSON file.');
	const suite = suiteSchema.parse(await Bun.file(positionals[0]).json());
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

if (import.meta.main) {
	try {
		process.exitCode = await runContractTester(process.argv.slice(2));
	} catch (error) {
		console.error(String(error));
		process.exitCode = 2;
	}
}
