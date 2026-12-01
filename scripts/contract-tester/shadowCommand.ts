import { requireAllFailures, withMissingUnits } from './requireAll';
import { formatShadowTable, parseUnitFilter, runShadowRouter } from './shadowRouter';

export interface ShadowCommandOptions {
	tasksDir: string;
	units?: string;
	format?: string;
	screenshots?: string;
	/** Exit 1 unless every row of every requested unit is `proven`. */
	requireAll?: boolean;
}

/** `--shadow`: prints one summary per unit and returns the process exit code. */
export async function runShadowCommand(
	root: string,
	options: ShadowCommandOptions
): Promise<number> {
	const requested = parseUnitFilter(options.units);
	const found = await runShadowRouter(root, options.tasksDir, requested, {
		screenshotsDir: options.screenshots
	});
	const summaries = options.requireAll ? withMissingUnits(found, requested) : found;
	console.log(
		options.format === 'table' ? formatShadowTable(summaries) : JSON.stringify(summaries, null, 2)
	);
	if (options.requireAll) {
		const failures = requireAllFailures(summaries);
		for (const failure of failures) console.error(`require-all: ${failure}`);
		return failures.length > 0 ? 1 : 0;
	}
	const failed = summaries.some((s) => s.refused > 0 || s.contractDefect > 0 || s.timedOut > 0);
	return failed ? 1 : 0;
}
