// @harness-uid u_kw7hf3onif
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { ExpectedCliError } from '../../../core/errors';
import { githubRepository } from '../../../services/planning-collaboration/design-canvas-service/committedCanvas';
import { designsRoot } from '../../../../packages/reports/src/utils/planning-collaboration/canvasManifest';
import type { DesignPublisher, Publication } from './designCanvasPublish.types';

/** The one repository whose pinned designs an approval is read from. */
const reviewed = 'https://github.com/dafuga/harness';

/** Before anything is paid for: the review must be able to pin what will be drawn. */
async function preflight(git: GitAdapter) {
	const repository = githubRepository(await git.run(['remote', 'get-url', 'origin']));
	if (repository.toLowerCase() !== reviewed)
		throw new ExpectedCliError(
			'A design review pins a dafuga/harness commit; origin is ' + repository
		);
	if (!(await git.run(['branch', '-r', '--contains', 'HEAD'])))
		throw new ExpectedCliError('Push HEAD before drawing: the design is committed on top of it.');
}

/** HEAD's tree with the canvas folder replaced by the drawn one, built in an index of its own. */
async function canvasTree(git: GitAdapter, folder: string, from: string) {
	const scratch = await mkdtemp(join(tmpdir(), 'harness-design-index-'));
	const env = { GIT_INDEX_FILE: join(scratch, 'index') };
	try {
		await git.run(['read-tree', 'HEAD'], { env });
		const old = (await git.run(['ls-files', '-z', '--', folder], { env })).split('\0');
		for (const path of old.filter(Boolean))
			await git.run(['update-index', '--force-remove', '--', path], { env });
		for (const file of await readdir(from)) {
			const blob = await git.run(['hash-object', '-w', '--', join(from, file)]);
			const entry = '100644,' + blob + ',' + folder + '/' + file;
			await git.run(['update-index', '--add', '--cacheinfo', entry], { env });
		}
		return await git.run(['write-tree'], { env });
	} finally {
		await rm(scratch, { recursive: true, force: true });
	}
}

/** Commit the canvas on top of HEAD and push it on a branch of its own; the checkout stays as is. */
async function publish(git: GitAdapter, canvasRoot: string, canvas: string): Promise<Publication> {
	const folder = designsRoot + '/' + canvas;
	const tree = await canvasTree(git, folder, join(canvasRoot, folder));
	const message = 'chore: draw the ' + canvas + ' design for review';
	const commit = await git.run(['commit-tree', tree, '-p', 'HEAD', '-m', message]);
	const branch = 'design/' + canvas + '-' + commit;
	await git.run(['push', 'origin', commit + ':refs/heads/' + branch]);
	return { commit, branch, repository: reviewed };
}

export function designCanvasPublisher(root: string): DesignPublisher {
	const git = new GitAdapter(root);
	return {
		preflight: () => preflight(git),
		publish: (canvasRoot, canvas) => publish(git, canvasRoot, canvas)
	};
}
