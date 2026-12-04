// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { loadUnits } from '../../../workflows/development-tooling/load-units/loadUnits';
import type { BuiltPartInput } from './buildTask.types';

/**
 * Pure: a file that belongs to the part `target` beside it: a path in its folder that starts with
 * its name and a dot, such as `Sidebar.examples.ts`, `Sidebar.HubPlansPage.svelte` or a
 * `Sidebar.examples/` folder of `Sidebar.svelte`. A shared part keeps per-page variants there.
 */
export function isCompanion(target: string, path: string) {
	const stem = posix.basename(target).replace(/\.[^.]+$/, '');
	const folder = posix.dirname(target);
	const within = folder === '.' || path.startsWith(`${folder}/`);
	const inside = folder === '.' ? path : path.slice(folder.length + 1);
	return path !== target && within && inside.startsWith(`${stem}.`);
}

/**
 * The companion files of `target` that the commit changed since the branch it started from, so
 * a landing or an adoption carries what the part's check ran with. A commit with no shared
 * history is compared with nothing: every companion it holds.
 */
export async function partCompanions(git: GitAdapter, commit: string, target: string) {
	const folder = posix.dirname(target);
	const base = (await git.attempt(['merge-base', 'HEAD', commit]))?.trim();
	const listed = base
		? await git.run(['diff', '--name-only', '-z', base, commit, '--', folder])
		: await git.run(['ls-tree', '-r', '-z', '--name-only', commit, '--', folder]);
	return listed.split('\0').filter((path) => path && isCompanion(target, path));
}

/** Bring each passed checkpoint's own files, companions included, onto the build branch in one commit. */
export async function landBuiltParts(root: string, parts: BuiltPartInput[]) {
	const git = new GitAdapter(root);
	const paths: string[] = [];
	for (const part of parts)
		for (const file of await ownFiles(git, part)) {
			if ((await git.attempt(['cat-file', '-e', `${part.checkpoint}:${file}`])) === undefined)
				continue;
			await git.run(['restore', '--source', part.checkpoint, '--staged', '--worktree', '--', file]);
			paths.push(file);
		}
	const subject =
		parts.length === 1
			? `feat: land the built ${parts[0].component}`
			: `feat: land ${parts.length} built parts`;
	return commitPaths(git, subject, paths);
}

/**
 * After a landing, write the registry manifests of the units that own the landed files, so the
 * registry says which parts a built page uses and a later change plan can read it. One commit,
 * none when no manifest changed. Returns HEAD.
 */
export async function indexBuiltUnits(root: string, files: string[], load = loadUnits) {
	const git = new GitAdapter(root);
	const loaded = await load(root);
	const units = loaded.fresh.manifests.filter((unit) =>
		unit.owns.source.some((file) => files.includes(file))
	);
	const written = units.length ? await loaded.repository.write(units) : [];
	const subject =
		units.length === 1 ? 'chore: index the built unit' : `chore: index ${units.length} built units`;
	return commitPaths(git, subject, written);
}

/** The part's files and, beside its target (the first), the companions its checkpoint changed. */
async function ownFiles(git: GitAdapter, part: BuiltPartInput) {
	const [target] = part.files;
	const companions = target ? await partCompanions(git, part.checkpoint, target) : [];
	return [...new Set([...part.files, ...companions])];
}

/** Commit only these paths when they differ from HEAD; returns HEAD either way. */
export async function commitPaths(git: GitAdapter, subject: string, paths: string[]) {
	if (paths.length) {
		await git.run(['add', '--', ...paths]);
		const staged = await git.attempt(['diff', '--cached', '--quiet', '--', ...paths]);
		if (staged === undefined) await git.run(['commit', '-m', subject, '--', ...paths]);
	}
	return (await git.run(['rev-parse', 'HEAD'])).trim();
}
