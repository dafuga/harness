// @harness-uid u_v2qwjopl53
import { ExpectedCliError } from '../../../core/development-tooling/errors';

const SHARED_CHECK_ENTRY = 'scripts/shared-checks/checkUnitRun.ts';

export async function requireSharedChecks(
	tryCommand: (bin: string, args: string[]) => Promise<{ ok: boolean }>,
	head: string
) {
	const found = await tryCommand('git', ['cat-file', '-e', `${head}:${SHARED_CHECK_ENTRY}`]);
	if (!found.ok)
		throw new ExpectedCliError(
			`Candidate ${head} is missing ${SHARED_CHECK_ENTRY}; tracker land needs harness test units. ` +
				`Run its own focused checks, then gh pr merge <PR> --squash --match-head-commit ${head} (owner: Chief of Staff).`
		);
}
