// @harness-uid u_sbz3zzk4fx
import { parseArgs } from 'node:util';
import { DEFAULT_SCRATCH_MAX_AGE_MS, sweepHarnessScratch } from './shared-checks/checkScratchSweep';

export function runScratchSweepCli(args = process.argv.slice(2)): number {
	const { values } = parseArgs({
		args,
		options: {
			apply: { type: 'boolean', default: false },
			'max-age-hours': { type: 'string' },
			json: { type: 'boolean', default: false }
		}
	});
	const hours = values['max-age-hours'] ? Number(values['max-age-hours']) : undefined;
	if (hours !== undefined && (!Number.isFinite(hours) || hours <= 0)) {
		console.error(`Expected positive --max-age-hours; got "${values['max-age-hours']}".`);
		return 2;
	}
	const maxAgeMs = hours ? hours * 60 * 60 * 1000 : DEFAULT_SCRATCH_MAX_AGE_MS;
	const result = sweepHarnessScratch({ apply: values.apply, maxAgeMs });
	if (values.json) {
		console.log(JSON.stringify(result, null, 2));
	} else {
		const mode = result.apply ? 'applied' : 'dry-run';
		console.log(
			`Scratch sweep (${mode}): ${result.candidates.length} eligible, ${result.removed.length} removed, ${result.skippedInUse.length} in-use, ${result.skippedRecent.length} recent, ${result.errors.length} errors.`
		);
	}
	return result.errors.length > 0 ? 1 : 0;
}

if (import.meta.main) {
	process.exitCode = runScratchSweepCli();
}
