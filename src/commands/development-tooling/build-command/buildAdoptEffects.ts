// @harness-uid u_kw7hf3onif
import { spawn, type SpawnOptions } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import type { AdoptEffects } from './buildAdopt.types';
import { partStem } from './buildTaskInput';
import { eyeMockSwitch } from './part-tester/partEyeMock';
import type { PartReport } from './part-tester/partTester.types';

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

/**
 * What the check is given of the environment: what a task check has, the user name (on a Mac
 * the eye reviewer's Claude CLI finds its sign-in by it) and the eye review's mock switch.
 */
function given(env: Record<string, string | undefined>) {
	const kept = ['PATH', 'HOME', 'TMPDIR', 'USER', 'LOGNAME', eyeMockSwitch];
	return Object.fromEntries(kept.flatMap((name) => (env[name] ? [[name, env[name]]] : [])));
}

/**
 * Run the check and say whether it exited 0. Its output is not read (the verdict is the
 * tester's report), so nothing it started and left running can hold the adoption open: the
 * check has ended when its own process has. One that cannot start, or is stopped at its time
 * limit, failed.
 */
function ran([program, ...argv]: string[], options: SpawnOptions) {
	return new Promise<boolean>((resolve) => {
		const child = spawn(program, argv, { ...options, stdio: 'ignore' });
		child.once('error', () => resolve(false));
		child.once('exit', (code) => resolve(code === 0));
	});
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
		check: (argv, timeoutMs) => ran(argv, { cwd: root, env: given(env), timeout: timeoutMs }),
		report: async (judge, part) => {
			const file = join(judge.out, `${partStem(part)}.json`);
			const text = await readFile(file, 'utf8').catch(() => undefined);
			return text === undefined ? undefined : (JSON.parse(text) as PartReport);
		}
	};
}
