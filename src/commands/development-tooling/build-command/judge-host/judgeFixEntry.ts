// @harness-uid u_kw7hf3onif
import { cp, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GitAdapter } from '../../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../../core/errors';
import { fixBuildJudge } from '../buildJudge';
import type { JudgeScope } from '../buildLookGate.types';
import type { PublishedPlan } from '../buildTask.types';
import type { FixAnswer } from './judgeHost.types';

const identity = {
	...{ GIT_AUTHOR_NAME: 'Harness judge', GIT_AUTHOR_EMAIL: 'judge@harness.invalid' },
	...{ GIT_COMMITTER_NAME: 'Harness judge', GIT_COMMITTER_EMAIL: 'judge@harness.invalid' }
};

/** Fix the judge in this tree and leave the answer, with a copy of each committed file. */
async function answer(root: string, request: string, result: string): Promise<FixAnswer> {
	const { plan, scope } = JSON.parse(await readFile(request, 'utf8')) as {
		plan: PublishedPlan;
		scope: JudgeScope;
	};
	const git = new GitAdapter(root);
	const base = await git.run(['rev-parse', 'HEAD']);
	const judge = await fixBuildJudge(root, plan, process.env, scope);
	const changed = await git.run(['diff', '--name-only', '-z', base, 'HEAD']);
	const files = changed.split('\0').filter(Boolean);
	for (const path of files) await cp(join(root, path), join(result, 'files', path));
	return { judge, files };
}

/** What the judging host runs for a build started elsewhere: `<request.json> <result folder>`. */
export async function judgeFix(paths: string[]): Promise<void> {
	const [request, result] = paths;
	Object.assign(process.env, identity);
	const said = await answer(process.cwd(), request, result).catch((error: unknown) => {
		// A refusal of the build is its answer; anything else is a fault of this host.
		if (error instanceof ExpectedCliError) return { refused: error.message };
		throw error;
	});
	await writeFile(join(result, 'answer.json'), JSON.stringify(said));
}

if (import.meta.main) await judgeFix(process.argv.slice(2));
