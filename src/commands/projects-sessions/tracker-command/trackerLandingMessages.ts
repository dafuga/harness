// @harness-uid u_v2qwjopl53
import { ExpectedCliError } from '../../../core/development-tooling/errors';

const NO_SHARED_CHECKS_MESSAGE =
	'tracker land needs harness test units, which this repository lacks. ' +
	'Run its own focused checks, then gh pr merge <PR> --squash --match-head-commit <head> (Chief of Staff approves).';

export async function requireSharedChecks(
	tryCommand: (bin: string, args: string[]) => Promise<{ ok: boolean }>,
	head: string
) {
	const found = await tryCommand('git', [
		'cat-file',
		'-e',
		head + ':scripts/shared-checks/checkUnitRun.ts'
	]);
	if (!found.ok) throw new ExpectedCliError(NO_SHARED_CHECKS_MESSAGE);
}
