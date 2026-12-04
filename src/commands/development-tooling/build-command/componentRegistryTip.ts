// @harness-uid u_kw7hf3onif
import type { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import type { RegistryConfig } from './componentRegistry.types';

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
