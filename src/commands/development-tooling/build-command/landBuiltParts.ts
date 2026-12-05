// @harness-uid u_kw7hf3onif
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { loadUnits } from '../../../workflows/development-tooling/load-units/loadUnits';
import type { BuiltPartInput } from './buildTask.types';

/** Bring each passed checkpoint's own files onto the build branch in one commit. */
export async function landBuiltParts(root: string, parts: BuiltPartInput[]) {
	const git = new GitAdapter(root);
	const paths: string[] = [];
	for (const part of parts)
		for (const file of part.files) {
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

/** Commit only these paths when they differ from HEAD; returns HEAD either way. */
export async function commitPaths(git: GitAdapter, subject: string, paths: string[]) {
	if (paths.length) {
		await git.run(['add', '--', ...paths]);
		const staged = await git.attempt(['diff', '--cached', '--quiet', '--', ...paths]);
		if (staged === undefined) await git.run(['commit', '-m', subject, '--', ...paths]);
	}
	return (await git.run(['rev-parse', 'HEAD'])).trim();
}
