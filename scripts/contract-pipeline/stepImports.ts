// @harness-uid u_h2cj5iwl23
import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const statement = /^[ \t]*import\s+(?:type\s+)?(?:[^'";]*?\s+from\s+)?['"]([^'"]+)['"];?/gm;
const endings = ['', '.ts', '.svelte', '.js', '/index.ts', '/index.js'];

/** The import statements of a source text as written: the path and the imported names, no code. */
export function importLines(text: string): string[] {
	return [...text.matchAll(statement)].map(([line]) => line.trim().replace(/\s+/g, ' '));
}

const isFile = (base: string) =>
	endings.some((ending) => existsSync(base + ending) && statSync(base + ending).isFile());

/** The path aliases of the package a file lives in, read from its svelte.config.js. */
function aliases(cwd: string, file: string): { root: string; map: Record<string, string> } {
	const root = resolve(cwd, /^packages\/[^/]+/.exec(file)?.[0] ?? '.');
	const map: Record<string, string> = { $lib: './src/lib' };
	const config = join(root, 'svelte.config.js');
	const body = existsSync(config)
		? /alias:\s*\{([^}]*)\}/.exec(readFileSync(config, 'utf8'))
		: null;
	for (const [, key, target] of (body?.[1] ?? '').matchAll(/([$\w]+):\s*['"]([^'"]+)['"]/g))
		map[key] = target;
	return { root, map };
}

/**
 * The import paths of a written file that name no file on disk: relative paths and the package's
 * aliases are checked; a package name or a framework module is not.
 */
export function unresolvedImports(cwd: string, file: string, text: string): string[] {
	const { root, map } = aliases(cwd, file);
	const specifiers = [...text.matchAll(statement)].map(([, specifier]) => specifier);
	return [...new Set(specifiers)].filter((specifier) => {
		const path = specifier.replace(/\.js$/, '');
		if (path.startsWith('.')) return !isFile(join(dirname(resolve(cwd, file)), path));
		const key = Object.keys(map).find((name) => path === name || path.startsWith(name + '/'));
		return key ? !isFile(join(root, map[key], path.slice(key.length))) : false;
	});
}
