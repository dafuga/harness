// @harness-uid u_kw7hf3onif
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join, relative, sep } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';
import { atomLibrary } from '../../../workflows/projects-sessions/generate-code/atomLibrary';
import { partScaffold } from './buildPartScaffold';
import type { PartScaffoldShape } from './buildPartScaffold.types';
import { briefReuse, configAliases, reuseFile, reuseFilePath, reuseUnits } from './buildReuse';
import type { BuildReuse } from './buildReuse.types';
import { commitPaths } from './landBuiltParts';
import type { BuildTargetInput, ReuseListInput } from './buildTask.types';

const packageRoot = (target: string) => /^(packages\/[^/]+)\//.exec(target)?.[1] ?? '.';

/**
 * The native atom library the target's package already uses, from the repository root; undefined
 * for a package without one, whose parts then start from the plain template.
 */
export function packageAtoms(root: string, target: string): string | undefined {
	const home = join(root, packageRoot(target));
	let library: string;
	try {
		library = atomLibrary(home);
	} catch {
		return undefined;
	}
	const folder = join(home, library);
	if (!existsSync(join(folder, 'HtmlButton.svelte'))) return undefined;
	return relative(root, folder).split(sep).join('/');
}

/**
 * Write a missing target from its kind's scaffold template, and its missing test from the
 * starting test. A file that exists is kept as it is. Returns the paths written.
 */
export async function seedTarget(
	root: string,
	input: BuildTargetInput,
	atoms: (target: string) => string | undefined
): Promise<{ scaffold?: PartScaffoldShape; paths: string[] }> {
	const { target, title, kind, test } = input;
	const file = join(root, target);
	if (existsSync(file)) return { paths: [] };
	await mkdir(dirname(file), { recursive: true });
	if (!kind || !test) {
		await writeFile(file, `<h1>${title}</h1>\n`);
		return { paths: [target] };
	}
	const scaffold = partScaffold({ kind, component: title, target, test }, atoms(target));
	await writeFile(file, scaffold.target);
	if (existsSync(join(root, test))) return { scaffold: scaffold.shape, paths: [target] };
	await mkdir(dirname(join(root, test)), { recursive: true });
	await writeFile(join(root, test), scaffold.test);
	return { scaffold: scaffold.shape, paths: [target, test] };
}

/** One lookup of each package's atom library, however many of its targets are seeded. */
export function atomsLookup(root: string): (target: string) => string | undefined {
	const known = new Map<string, string | undefined>();
	return (target: string) => {
		const home = packageRoot(target);
		if (!known.has(home)) known.set(home, packageAtoms(root, target));
		return known.get(home);
	};
}

/**
 * List every registered component the page's package can import, commit the list beside the
 * plan, and return what a brief names. The package's svelte.config.js is read, never run.
 */
export async function listReuse(
	root: string,
	input: ReuseListInput
): Promise<BuildReuse | undefined> {
	const config = join(root, packageRoot(input.target), 'svelte.config.js');
	const aliases = configAliases(await readFile(config, 'utf8').catch(() => ''));
	const read = (path: string) =>
		existsSync(join(root, path)) ? readFileSync(join(root, path), 'utf8') : undefined;
	const units = reuseUnits(input.target, input.components, { aliases, skip: input.skip, read });
	if (!units.length) return undefined;
	const file = reuseFilePath(input.plan.folder);
	await mkdir(dirname(join(root, file)), { recursive: true });
	await writeFile(join(root, file), reuseFile(input.target, units));
	const subject = `chore: list the reusable components for ${input.plan.name}`;
	await commitPaths(new GitAdapter(root), subject, [file]);
	return { file, units: briefReuse(input.target, units) };
}
