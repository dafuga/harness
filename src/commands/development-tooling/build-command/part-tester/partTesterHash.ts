// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, relative, resolve } from 'node:path';
import type { PartRows } from '../buildPartRows.types';

/** The tester's own folder, relative to the repository it is run in. */
export const partTesterFolder = 'src/commands/development-tooling/build-command/part-tester';

/** The file a part task's check runs. */
export const partTesterEntry = `${partTesterFolder}/partTesterCheck.ts`;

/** The design pictures the fixed rows name: the crops built parts are held against. */
async function fixedCrops(file: string): Promise<string[]> {
	try {
		const fixed = JSON.parse(await readFile(file, 'utf8')) as { parts?: PartRows[] };
		// A part's own picture and its dark one.
		const pictures = (fixed.parts ?? []).flatMap((part) => [part.picture, part.dark?.picture]);
		const named = pictures.filter((name): name is string => !!name);
		return [...new Set(named)].sort().map((name) => join(dirname(file), name));
	} catch {
		return [];
	}
}

/**
 * One hash over the fixed rows, every design crop they name and every file of the tester. The
 * build records it before any worker starts and the tester recomputes it in the worker's
 * folder: a different hash means the judge, or a picture it judges against, is not the one the
 * build fixed, and the part cannot pass. A named crop that is not there counts as empty.
 */
export async function partTesterHash(repo: string, rows: string): Promise<string> {
	const folder = join(repo, partTesterFolder);
	const names = (await readdir(folder)).filter((name) => name.endsWith('.ts')).sort();
	const crops = await fixedCrops(resolve(repo, rows));
	const hash = createHash('sha256');
	for (const file of [resolve(repo, rows), ...crops, ...names.map((name) => join(folder, name))])
		hash
			.update(relative(repo, file))
			.update('\0')
			.update(await readFile(file).catch(() => ''))
			.update('\0');
	return hash.digest('hex');
}
