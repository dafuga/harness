import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { registryFileText } from '../../../src/commands/development-tooling/build-command/componentRegistry';
import type {
	RegistryClaim,
	RegistryConfig
} from '../../../src/commands/development-tooling/build-command/componentRegistry.types';
import { createTempDirectory } from '../../support/temporary';

export const shared = 'packages/hub/src/components/shared-primitives';
export const chip = `${shared}/StatusChip.svelte`;
export const pill = `${shared}/Pill.svelte`;
export const pillTest = 'packages/hub/test/components/shared-primitives/pill.test.ts';

/** The registry of the fixture project: a local bare repository stands in for the remote. */
export const repoConfig: RegistryConfig = {
	...{ remote: 'origin', branch: 'build/integration', file: 'harness.build.registry.json' },
	...{ refs: 'refs/harness/components', publish: true, publishTries: 4 }
};

export const pillClaim = (commit?: string): RegistryClaim => ({
	...{ component: 'Pill', target: pill, files: [pill, pillTest], receipt: 'ab12' },
	...(commit ? { commit } : {})
});

export const git = (cwd: string, ...args: string[]) =>
	execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();

/** Write these files into a clone and stage them. */
export function write(root: string, files: Record<string, string>) {
	for (const [path, text] of Object.entries(files)) {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	}
	git(root, 'add', '--', ...Object.keys(files));
}

function clone(base: string, name: string) {
	const root = join(base, name);
	git(base, 'clone', '-q', join(base, 'origin.git'), name);
	git(root, 'config', 'user.name', name);
	git(root, 'config', 'user.email', `${name}@example.invalid`);
	return root;
}

/**
 * A remote and two batches' clones, each on its own branch cut from main before the shared
 * branch got StatusChip: neither batch has the file, and neither ever rebases to see it.
 */
export async function registryRepos() {
	const base = await createTempDirectory('harness-registry-');
	git(base, 'init', '-q', '--bare', '-b', 'main', 'origin.git');
	const a = clone(base, 'a');
	write(a, { 'README.md': 'project\n' });
	git(a, 'commit', '-q', '-m', 'chore: start');
	git(a, 'push', '-q', 'origin', 'HEAD:main');
	git(a, 'checkout', '-q', '-b', 'build/integration');
	write(a, { [chip]: '<span>chip</span>\n' });
	git(a, 'commit', '-q', '-m', 'feat: share StatusChip');
	const commit = git(a, 'rev-parse', 'HEAD');
	const entry = {
		...{ component: 'StatusChip', target: chip, files: [chip], owner: 'xy6k6y' },
		...{ status: 'EXISTING' as const, branch: 'build/integration', commit, receipt: 'ab12' },
		at: '2026-12-04T15:00:00.000Z'
	};
	write(a, { [repoConfig.file]: registryFileText([entry]) });
	git(a, 'commit', '-q', '-m', 'chore: register StatusChip');
	git(a, 'push', '-q', 'origin', 'build/integration');
	git(a, 'checkout', '-q', '-b', 'batch-a', 'main');
	git(a, 'branch', '-q', '-D', 'build/integration');
	const b = clone(base, 'b');
	git(b, 'checkout', '-q', '-b', 'batch-b', 'origin/main');
	const origin = join(base, 'origin.git');
	return {
		...{ base, origin, a, b, chipCommit: commit },
		tip: () => git(origin, 'rev-parse', 'build/integration'),
		refs: () => git(origin, 'for-each-ref', '--format=%(refname)').split('\n'),
		done: () => rmSync(base, { recursive: true, force: true })
	};
}

/** A build's passed Pill on its own branch: its two files, and a stray file of the batch. */
export function builtPill(root: string) {
	write(root, { [pill]: '<span>pill</span>\n', [pillTest]: 'pill\n', 'batch-notes.txt': 'x\n' });
	git(root, 'commit', '-q', '-m', 'feat: land the built Pill');
	return git(root, 'rev-parse', 'HEAD');
}

/** Another batch's commit landing on the shared branch, as a push that wins a race. */
export function pushOther(root: string, name: string) {
	git(root, 'fetch', '-q', 'origin', 'build/integration');
	const tree = git(root, 'rev-parse', 'FETCH_HEAD^{tree}');
	const made = git(root, 'commit-tree', tree, '-p', 'FETCH_HEAD', '-m', `chore: ${name}`);
	git(root, 'push', '-q', 'origin', `${made}:refs/heads/build/integration`);
	return made;
}
