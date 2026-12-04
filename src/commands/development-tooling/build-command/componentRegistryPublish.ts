// @harness-uid u_kw7hf3onif
import { randomBytes } from 'node:crypto';
import { rm } from 'node:fs/promises';
import { resolve } from 'node:path';
import type { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { parseRegistryFile, registryFileText, upsertEntry } from './componentRegistry';
import type { RegistryConfig, RegistryEntry } from './componentRegistry.types';

/** The tool's own commits carry its name, whatever the checkout's git identity is. */
export const registryIdentity = {
	...{ GIT_AUTHOR_NAME: 'harness build', GIT_AUTHOR_EMAIL: 'build@harness.invalid' },
	...{ GIT_COMMITTER_NAME: 'harness build', GIT_COMMITTER_EMAIL: 'build@harness.invalid' }
};

/** The shared branch's tip on the remote, fetched; undefined when the remote has no such branch. */
export async function sharedTip(git: GitAdapter, config: RegistryConfig, branch = config.branch) {
	const listed = await git.run(['ls-remote', config.remote, `refs/heads/${branch}`]);
	const tip = listed.split(/\s+/)[0];
	if (!tip) return undefined;
	if ((await git.attempt(['cat-file', '-e', `${tip}^{commit}`])) === undefined)
		await git.run(['fetch', '--quiet', '--no-tags', config.remote, `refs/heads/${branch}`]);
	return tip;
}

/**
 * Two commits on the shared branch's tip, made in a private index so the checkout, its index and
 * its branch stay as they are: the component's own files as its build left them, then the list's
 * file with the entry pinned to that first commit.
 */
async function shareCommits(
	git: GitAdapter,
	config: RegistryConfig,
	pass: { entry: RegistryEntry; source: string },
	tip: string
) {
	const { entry, source } = pass;
	// Git names the path from the repository root, which is not always where this process stands.
	const name = `registry-${randomBytes(6).toString('hex')}`;
	const index = resolve(git.root, await git.run(['rev-parse', '--git-path', name]));
	const env = { ...registryIdentity, GIT_INDEX_FILE: index };
	const add = (mode: string, blob: string, path: string) =>
		git.run(['update-index', '--add', '--cacheinfo', `${mode},${blob},${path}`], { env });
	try {
		await git.run(['read-tree', tip], { env });
		for (const file of entry.files) {
			const [mode, , blob] = ((await git.attempt(['ls-tree', source, '--', file])) ?? '').split(
				/\s+/
			);
			if (blob) await add(mode, blob, file);
		}
		const tree = await git.run(['write-tree'], { env });
		const same = tree === (await git.run(['rev-parse', `${tip}^{tree}`]));
		const subject = `feat: share the passed ${entry.component}`;
		const files = same
			? tip
			: await git.run(['commit-tree', tree, '-p', tip, '-m', subject], { env });
		const before = parseRegistryFile(await git.attempt(['show', `${tip}:${config.file}`]));
		const pinned = { ...entry, status: 'EXISTING' as const, branch: config.branch, commit: files };
		const text = registryFileText(upsertEntry(before, pinned));
		await add(
			'100644',
			await git.run(['hash-object', '-w', '--stdin'], { input: text }),
			config.file
		);
		const listed = await git.run(['write-tree'], { env });
		const note = `chore: list ${entry.component} as an existing shared component`;
		const list = await git.run(['commit-tree', listed, '-p', files, '-m', note], { env });
		return { files, list };
	} finally {
		await rm(index, { force: true });
	}
}

/**
 * Flip a passed component to EXISTING on the shared branch: push its own files and its entry and
 * nothing else of the build. The push is never forced: one that loses a race is made again on the
 * new tip, up to the configured tries, and a publish that gives up leaves the branch as others
 * made it. `raced` is called before each push, for tests of a lost race.
 */
export async function publishComponent(
	git: GitAdapter,
	config: RegistryConfig,
	pass: { entry: RegistryEntry; source: string },
	hooks: { raced?: (attempt: number) => Promise<void> } = {}
): Promise<{ published: boolean; commit?: string; tries: number }> {
	for (let attempt = 1; attempt <= config.publishTries; attempt++) {
		const tip = await sharedTip(git, config);
		if (!tip) return { published: false, tries: attempt };
		const made = await shareCommits(git, config, pass, tip);
		await hooks.raced?.(attempt);
		const to = `${made.list}:refs/heads/${config.branch}`;
		const pushed = await git.exec(['push', '--quiet', config.remote, to]);
		if (pushed.code === 0) return { published: true, commit: made.files, tries: attempt };
	}
	return { published: false, tries: config.publishTries };
}
