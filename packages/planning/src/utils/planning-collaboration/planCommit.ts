// @harness-uid u_ohtelrq27t
import type { Git } from './planGit';
import { safePath } from './planGit';
import type { Files } from './plan-write/clean';

export async function stageFiles(git: Git, files: Files, index: string): Promise<string> {
	let entries = '';
	for (const [path, content] of Object.entries(files)) {
		await safePath(git, path);
		const data = path.endsWith('.png')
			? await git.run(['lfs', 'clean', '--', path], content)
			: content;
		const oid = (await git.run(['hash-object', '-w', '--stdin'], data)).toString().trim();
		entries += `100644 ${oid}\t${path}\0`;
	}
	await stageIndexEntries(git, entries, index);
	return entries;
}

export async function stageIndexEntries(git: Git, entries: string, index: string): Promise<void> {
	if (entries) {
		await git.run(['update-index', '-z', '--index-info'], entries, { GIT_INDEX_FILE: index });
	}
}

export { planCommit, requireLfsFilters } from './plan-write/planCommit';

export type { CommitContext } from './planCommit.types';
