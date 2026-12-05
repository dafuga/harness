// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import { declaredObject, exported, squeezed } from './exampleCompat';
import type { ExampleModule, ExampleRead } from './exampleSources.types';
import { topLevel } from './propCompat';

/** How many modules deep an example is followed: a companion, its page files and no further. */
const deepest = 4;
const linked = /(?:import|export)\s*\{([^}]*)\}\s*from\s*['"](\.{1,2}\/[^'"]+)['"]/g;

/** Pure: the names a module takes from a relative module: local name to [specifier, its name]. */
function imports(text: string): Map<string, [string, string]> {
	const found = new Map<string, [string, string]>();
	for (const [, names, from] of text.matchAll(linked))
		for (const item of names.split(',')) {
			const [name, local = name] = item
				.replace(/^\s*type\s+/, '')
				.trim()
				.split(/\s+as\s+/);
			if (name) found.set(local.trim(), [from, name.trim()]);
		}
	return found;
}

/** The module a relative specifier names, with or without its extension. */
async function load(from: string, specifier: string, read: ExampleRead) {
	const base = posix.join(posix.dirname(from), specifier);
	for (const path of [base, `${base}.ts`, `${base}.js`, `${base}/index.ts`]) {
		// A folder, or a file the reader cannot open, is no module.
		const text = await read(path).catch(() => undefined);
		if (text !== undefined) return { path, text };
	}
	return undefined;
}

/** The object `name` holds in the module, imported or not, with its spreads and page entries followed. */
async function objectOf(
	module: ExampleModule,
	name: string,
	read: ExampleRead,
	depth: number
): Promise<string | undefined> {
	if (depth > deepest) return undefined;
	const body = declaredObject(module.text, name);
	if (body !== undefined) return expand(module, body, read, depth);
	const from = imports(module.text).get(name);
	const next = from && (await load(module.path, from[0], read));
	return next ? objectOf(next, from[1], read, depth + 1) : undefined;
}

/** One entry as it reads once followed: `...pages` by the entries of pages, `Page` by its object. */
async function followed(module: ExampleModule, entry: string, read: ExampleRead, depth: number) {
	const spread = /^\.\.\.\s*([\w$]+)$/.exec(entry);
	const named = /^([\w$]+)(?:\s*:\s*([\w$]+))?$/.exec(entry);
	const name = spread?.[1] ?? named?.[2] ?? named?.[1];
	const value = name && (await objectOf(module, name, read, depth + 1));
	if (!value) return entry;
	return spread ? value : `${named![1]}: {${value}}`;
}

/** The entries of an object's body, each followed into the modules it names. */
async function expand(module: ExampleModule, body: string, read: ExampleRead, depth: number) {
	const entries: string[] = [];
	for (const entry of topLevel(body, ',')) entries.push(await followed(module, entry, read, depth));
	return entries.join(',\n');
}

/**
 * A part's source as its examples read: when `example` or `examples` comes from a companion
 * module, or names page objects kept in files of their own, the followed object is put before
 * the source, so the readers of examples judge the entries and not the names that import them.
 * The source as it is when nothing is followed; undefined when the revision lacks the part.
 */
export async function examplesSource(path: string, read: ExampleRead) {
	const text = await read(path);
	if (text === undefined) return undefined;
	const followed: string[] = [];
	for (const name of ['example', 'examples']) {
		const inline = exported(text, name);
		const body = await objectOf({ path, text }, name, read, 0);
		if (
			body !== undefined &&
			(inline === undefined || squeezed(`{${body}}`) !== squeezed(`{${inline}}`))
		)
			followed.push(`export const ${name} = {\n${body}\n};`);
	}
	return followed.length ? `${followed.join('\n')}\n${text}` : text;
}

/** Each part's source by its path, as its examples read: what a task brief is given of its children. */
export async function examplesByPath(paths: string[], read: ExampleRead) {
	const sources = await Promise.all(paths.map((path) => examplesSource(path, read)));
	return Object.fromEntries(paths.map((path, index) => [path, sources[index]]));
}
