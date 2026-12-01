// @harness-uid u_h2cj5iwl23
import { readRowDataFormats } from './rowDataFormats';
import { rowDataSettings, runRowData } from './rowDataRun';

const usage = 'Usage: rowDataCli.ts <tasks-directory> <output-directory> [unit...]';

/**
 * The row data stage of the contract pipeline: give every contract check that has none the data
 * the shared tester decides it from, proven against the existing code. Usage:
 * bun scripts/contract-pipeline/rowDataCli.ts <tasks-directory> <output-directory> [unit...]
 *
 * Environment: HARNESS_ROW_DATA_FORMATS (the tester's format documentation; default
 * scripts/contract-tester/README.md), HARNESS_ROW_DATA_STAGE (contract, the default, or build),
 * HARNESS_ROW_DATA_EFFORT (low or medium), HARNESS_ROW_DATA_ROUNDS (default 2),
 * HARNESS_ROW_DATA_PARALLEL (units at once, default 3), HARNESS_ROW_DATA_CALL_BUDGET,
 * HARNESS_ROW_DATA_UNIT_SECONDS (no new round for a unit after this, default 180) and
 * HARNESS_STEP_TESTER_SECONDS (one tester run, default 60).
 */
export async function runRowDataCommand(argv: string[] = process.argv.slice(2)): Promise<void> {
	const [tasks, out, ...units] = argv;
	if (!tasks || !out) throw new Error(usage);
	const cwd = process.cwd();
	const stop = new AbortController();
	process.once('SIGINT', () => stop.abort(new Error('Interrupted.')));
	const report = await runRowData({
		...rowDataSettings(),
		cwd,
		tasks,
		out,
		units,
		signal: stop.signal,
		formats: readRowDataFormats(cwd),
		onUnit: (unit) => console.log(JSON.stringify({ ...unit, unproven: unit.unproven.length }))
	});
	console.log(JSON.stringify({ model: report.model, ...report.totals }));
}

if (import.meta.main)
	void runRowDataCommand().catch((error: unknown) => {
		console.error(error instanceof Error ? error.message : 'Row data stage failed.');
		process.exitCode = 1;
	});
