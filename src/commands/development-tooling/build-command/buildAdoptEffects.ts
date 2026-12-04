// @harness-uid u_kw7hf3onif
import { execFile } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import type { AdoptEffects } from './buildAdopt.types';
import { partStem } from './buildTaskInput';
import { eyeMockSwitch } from './part-tester/partEyeMock';
import type { PartReport } from './part-tester/partTester.types';

const run = promisify(execFile);
const commitName = /^[0-9a-f]{7,64}$/;
const listed = (text: string) => text.split('\0').filter(Boolean);

/** Each file as `source` has it, in the working tree only; a file `source` lacks is removed. */
async function restore(git: GitAdapter, root: string, source: string, files: string[]) {
	for (const file of files) {
		const held = await git.attempt(['cat-file', '-e', `${source}:${file}`]);
		if (held === undefined) await rm(join(root, file), { force: true });
		else await git.run(['restore', '--source', source, '--worktree', '--', file]);
	}
}

/** What a part check is given of the environment: a task check's, and the eye review's mock switch. */
function given(env: Record<string, string | undefined>) {
	const mock = env[eyeMockSwitch];
	return {
		...{ PATH: env.PATH, HOME: env.HOME, TMPDIR: env.TMPDIR },
		...(mock === undefined ? {} : { [eyeMockSwitch]: mock })
	};
}

/** Live effects of an adoption in the build's own tree: Git, the one check and the tester's report. */
export function adoptEffects(
	root: string,
	env: Record<string, string | undefined> = process.env
): AdoptEffects {
	const git = new GitAdapter(root);
	return {
		has: async (commit) =>
			commitName.test(commit) &&
			(await git.attempt(['cat-file', '-e', `${commit}^{commit}`])) !== undefined,
		changed: async (files) => {
			const differs = await git.run(['diff', '--name-only', '-z', 'HEAD', '--', ...files]);
			const fresh = await git.run(['ls-files', '-z', '--others', '--', ...files]);
			const found = new Set([...listed(differs), ...listed(fresh)]);
			return files.filter((file) => found.has(file));
		},
		restore: (source, files) => restore(git, root, source, files),
		check: ([program, ...argv], timeoutMs) =>
			run(program, argv, {
				...{ cwd: root, env: given(env), timeout: timeoutMs },
				maxBuffer: 64 * 1024 * 1024
			}).then(
				() => true,
				() => false
			),
		report: async (judge, part) => {
			const file = join(judge.out, `${partStem(part)}.json`);
			const text = await readFile(file, 'utf8').catch(() => undefined);
			return text === undefined ? undefined : (JSON.parse(text) as PartReport);
		}
	};
}
