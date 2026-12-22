// @harness-uid u_cmf8wn3jth
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { CommitFilesRequest, CommitGit, CommittedFiles } from './commitFiles.types';

/**
 * Make one commit of the parent's tree plus exact bytes. The checkout, its index and every
 * ref stay untouched: filters never run, and each call has its own private index.
 */
export async function commitFiles(
	git: CommitGit,
	{ parent, files, message }: CommitFilesRequest
): Promise<CommittedFiles> {
	const scratch = await mkdtemp(join(tmpdir(), 'commit-files-'));
	const index = join(scratch, 'index');
	const run = async (args: string[], options: { index?: string; input?: Buffer } = {}) =>
		(await git(args, options)).trimEnd();
	try {
		await run(['read-tree', parent], { index });
		for (const { path, bytes } of files) {
			const blob = await run(['hash-object', '-w', '--stdin'], { input: Buffer.from(bytes) });
			await run(['update-index', '--add', '--cacheinfo', `100644,${blob},${path}`], { index });
		}
		const tree = await run(['write-tree'], { index });
		const commit = await run(['commit-tree', tree, '-p', parent, '-m', message]);
		return { commit, tree };
	} finally {
		await rm(scratch, { recursive: true, force: true });
	}
}
