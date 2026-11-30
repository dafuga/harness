// @harness-uid u_tb7nr5eqgf
import { lstat, mkdir, mkdtemp, readlink, rename, rm, symlink } from 'node:fs/promises';
import { dirname, join } from 'node:path';

/** What a path holds right now: nothing, a link (with its target) or something else. */
export async function inspectLink(
	path: string
): Promise<{ kind: 'absent' } | { kind: 'link'; target: string } | { kind: 'other' }> {
	try {
		const info = await lstat(path);
		return info.isSymbolicLink()
			? { kind: 'link', target: await readlink(path) }
			: { kind: 'other' };
	} catch {
		return { kind: 'absent' };
	}
}

/** Points `path` at `target` in one atomic rename, so no reader ever sees it missing. */
export async function replaceSymlink(path: string, target: string): Promise<void> {
	await mkdir(dirname(path), { recursive: true });
	const directory = await mkdtemp(join(dirname(path), '.tracker-link-'));
	const temporary = join(directory, 'link');
	try {
		await symlink(target, temporary);
		await rename(temporary, path);
	} finally {
		await rm(directory, { recursive: true, force: true });
	}
}
