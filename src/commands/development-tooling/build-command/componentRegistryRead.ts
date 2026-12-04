// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import type { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { mergeRegistry, parseRegistryFile, registryEntry } from './componentRegistry';
import type { RegistryConfig, RegistryRow } from './componentRegistry.types';
import { sharedTip } from './componentRegistryPublish';

const parsed = (text: string): unknown => {
	try {
		return JSON.parse(text);
	} catch {
		return undefined;
	}
};

/**
 * The rows the list's refs hold on the remote, or the one ref `only` names. A ref's commit keeps
 * its entry as its message; a ref that moved while it was read is left for the next view.
 */
export async function refRows(
	git: GitAdapter,
	config: RegistryConfig,
	only?: string
): Promise<RegistryRow[]> {
	const pattern = only ?? `${config.refs}/*`;
	const listed = (await git.run(['ls-remote', config.remote, pattern])).split('\n');
	const refs = listed.filter(Boolean).map((line) => line.split(/\s+/));
	if (!refs.length) return [];
	const names = refs.map((ref) => ref[1]);
	await git.attempt(['fetch', '--quiet', '--no-tags', config.remote, ...names]);
	const rows: RegistryRow[] = [];
	for (const [oid] of refs) {
		const text = await git.attempt(['show', '-s', '--format=%B', oid]);
		const entry = text === undefined ? undefined : registryEntry.safeParse(parsed(text));
		if (entry?.success) rows.push({ ...entry.data, from: 'ref', oid });
	}
	return rows;
}

/** The components of `targets` a shared branch holds as files, each pinned to the branch's tip. */
async function treeRows(
	git: GitAdapter,
	at: { branch: string; tip: string; time: string },
	targets: string[]
): Promise<RegistryRow[]> {
	if (!targets.length) return [];
	const found = await git.attempt(['ls-tree', '-r', '--name-only', at.tip, '--', ...targets]);
	const files = (found ?? '').split('\n').filter(Boolean);
	return files.map((target) => ({
		...{ component: posix.basename(target).replace(/\.[^.]+$/, ''), target, files: [target] },
		...{ owner: at.branch, status: 'EXISTING' as const, branch: at.branch, commit: at.tip },
		...{ at: at.time, from: 'tree' as const }
	}));
}

/**
 * One view of the list, read through the remote without touching the checkout's branch: the
 * shared branch's file, the refs of planned components, and those of `targets` that a shared
 * branch (or one named under `also`, such as main) already holds as files.
 */
export async function viewRegistry(
	git: GitAdapter,
	config: RegistryConfig,
	targets: string[],
	time: string
): Promise<RegistryRow[]> {
	const tip = await sharedTip(git, config);
	const text = tip ? await git.attempt(['show', `${tip}:${config.file}`]) : undefined;
	const trees = tip ? await treeRows(git, { branch: config.branch, tip, time }, targets) : [];
	for (const branch of config.also ?? []) {
		const other = await sharedTip(git, config, branch);
		if (other) trees.push(...(await treeRows(git, { branch, tip: other, time }, targets)));
	}
	return mergeRegistry(parseRegistryFile(text), await refRows(git, config), trees);
}
