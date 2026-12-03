// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { join, relative, resolve } from 'node:path';

/** The tester's own folder, relative to the repository it is run in. */
export const partTesterFolder = 'src/commands/development-tooling/build-command/part-tester';

/** The file a part task's check runs. */
export const partTesterEntry = `${partTesterFolder}/partTesterCheck.ts`;

/**
 * One hash over the fixed rows and every file of the tester. The build records it before any
 * worker starts and the tester recomputes it in the worker's folder: a different hash means the
 * judge is not the one the build fixed, and the part cannot pass.
 */
export async function partTesterHash(repo: string, rows: string): Promise<string> {
	const folder = join(repo, partTesterFolder);
	const names = (await readdir(folder)).filter((name) => name.endsWith('.ts')).sort();
	const hash = createHash('sha256');
	for (const file of [resolve(repo, rows), ...names.map((name) => join(folder, name))])
		hash
			.update(relative(repo, file))
			.update('\0')
			.update(await readFile(file))
			.update('\0');
	return hash.digest('hex');
}
