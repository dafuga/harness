// @harness-uid u_kw7hf3onif
import { posix } from 'node:path';
import { packageOf } from './componentRegistry';

const comments = /\/\*[\s\S]*?\*\/|<!--[\s\S]*?-->|(^|\s)\/\/[^\n]*/g;
const named = /\bfrom\s+['"]([^'"]+)['"]|\bimport\s*\(?\s*['"]([^'"]+)['"]/g;

/** SvelteKit's own alias for a package's library folder, which no config declares. */
const kitAliases: Record<string, string> = { $lib: './src/lib' };

/** The endings an import may leave out of the file it names. */
const endings = ['.ts', '.js', '.svelte.ts', '.svelte.js', '/index.ts', '/index.js'];

/**
 * Pure: every module a source file imports or re-exports from, once each and as written, without
 * a `?query`: static and dynamic imports, and a style's `@import`. None is read from a comment.
 */
export function importSpecifiers(text: string): string[] {
	const code = text.replace(comments, '$1');
	const found = [...code.matchAll(named)].map((match) => (match[1] ?? match[2]).split('?')[0]);
	return [...new Set(found)];
}

/** Pure: the path an import names from the repository root, before its ending is settled. */
function importPath(from: string, specifier: string, aliases: Record<string, string>) {
	if (/^\.\.?\//.test(specifier))
		return posix.normalize(posix.join(posix.dirname(from), specifier));
	const all = { ...kitAliases, ...aliases };
	const names = Object.keys(all).sort((left, right) => right.length - left.length);
	const name = names.find((alias) => specifier === alias || specifier.startsWith(alias + '/'));
	if (!name) return undefined;
	return posix.normalize(posix.join(packageOf(from), all[name], specifier.slice(name.length)));
}

/**
 * Pure: the repository files an import of `from` may name, the path as written first: a relative
 * import, or one through an alias of the importer's package (`aliases`, as its svelte.config.js
 * declares them). A package or a framework module names none.
 */
export function importCandidates(
	from: string,
	specifier: string,
	aliases: Record<string, string>
): string[] {
	const path = importPath(from, specifier, aliases);
	if (path === undefined) return [];
	const typed = path.endsWith('.js') ? [path.slice(0, -3) + '.ts'] : [];
	return [path, ...typed, ...endings.map((ending) => path + ending)];
}
