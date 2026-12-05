// @harness-uid u_kw7hf3onif
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import type { ChangeLookup, ChangeVerdict } from './buildChange.types';
import { changeReportFile } from './buildChangeCheck';
import type { BuildPart, PublishedPlan, TaskBuild } from './buildTask.types';

/** Tests that import a source file: by its file name, or by its route folder for a +page. */
async function importingTests(git: GitAdapter, source: string) {
	const parts = source.split('/');
	const name = parts.at(-1)!;
	const needle = name.startsWith('+') ? parts.slice(-2).join('/') : `/${name}`;
	const found = await git.attempt([
		'grep',
		'-l',
		'-F',
		'-e',
		needle,
		'--',
		'*.test.ts',
		'*.spec.ts'
	]);
	return (found ?? '').split('\n').filter(Boolean);
}

/** The tests of a checkout that name a source file: read-only for an edit of that file. */
export const testsNaming = (root: string, source: string) =>
	importingTests(new GitAdapter(root), source);

/**
 * What a change build reads from the tree before it orders its parts: the blob each existing
 * unit starts from, and the tests of a unit whose plan row names none.
 */
export async function changeLookup(
	root: string,
	plan: PublishedPlan,
	target: string,
	base: string
): Promise<ChangeLookup> {
	const git = new GitAdapter(root);
	const rows = [...plan.main, ...plan.shared].filter((row) => row.source);
	const blobs = new Map<string, string>();
	const tests = new Map<string, string[]>();
	if (rows.length)
		for (const source of new Set([...rows.map((row) => row.source!), target])) {
			const blob = await git.attempt(['rev-parse', '--verify', '--quiet', `${base}:${source}`]);
			if (blob) blobs.set(source, blob);
			tests.set(source, await importingTests(git, source));
		}
	return {
		exists: (path) => existsSync(join(root, path)),
		blob: (path) => blobs.get(path),
		testsOf: (source) => tests.get(source) ?? []
	};
}

/** The change check's report on an edited part, from the file it left outside the task folder. */
export async function changeVerdict(build: TaskBuild, part: BuildPart) {
	const text = await readFile(changeReportFile(build, part.component), 'utf8').catch(
		() => undefined
	);
	return text === undefined ? undefined : (JSON.parse(text) as ChangeVerdict);
}
