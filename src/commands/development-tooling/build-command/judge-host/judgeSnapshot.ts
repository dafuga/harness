// @harness-uid u_kw7hf3onif
import { copyFile, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { GitAdapter } from '../../../../adapters/git-source-history/GitAdapter';

const author = {
	...{ GIT_AUTHOR_NAME: 'Harness judge', GIT_AUTHOR_EMAIL: 'judge@harness.invalid' },
	...{ GIT_COMMITTER_NAME: 'Harness judge', GIT_COMMITTER_EMAIL: 'judge@harness.invalid' }
};

/**
 * A commit of the working tree as it is, the worker's uncommitted files included and ignored
 * ones not, made through an index of its own: no branch, index or file of the tree changes.
 */
export async function snapshotTree(repo: string): Promise<string> {
	const git = new GitAdapter(repo);
	const folder = await mkdtemp(join(tmpdir(), 'judge-index-'));
	const index = join(folder, 'index');
	const env = { GIT_INDEX_FILE: index, ...author };
	try {
		// The tree's own index knows which files are unchanged: a copy of it spares reading them.
		const own = resolve(repo, await git.run(['rev-parse', '--git-path', 'index']));
		await copyFile(own, index).catch(() => git.run(['read-tree', 'HEAD'], { env }));
		await git.run(['add', '-A'], { env });
		const tree = await git.run(['write-tree'], { env });
		const subject = 'chore: the working tree handed to the judging host';
		return await git.run(['commit-tree', tree, '-p', 'HEAD', '-m', subject], { env });
	} finally {
		await rm(folder, { recursive: true, force: true });
	}
}
