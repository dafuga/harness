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

const known = new Map<string, Record<string, string>>();

/** The `paths` of a tsconfig.json as alias name to absolute folder; none when it cannot be read. */
function tsconfigPaths(directory: string): Record<string, string> {
	try {
		const config = JSON.parse(readFileSync(join(directory, 'tsconfig.json'), 'utf8')) as {
			compilerOptions?: { baseUrl?: string; paths?: Record<string, unknown> };
		};
		const base = resolve(directory, config.compilerOptions?.baseUrl ?? '.');
		const paths = Object.entries(config.compilerOptions?.paths ?? {});
		return Object.fromEntries(
			paths.flatMap(([key, targets]) => {
				const target: unknown = Array.isArray(targets) ? targets[0] : undefined;
				if (!key.endsWith('/*') || typeof target !== 'string') return [];
				return [[key.slice(0, -2), resolve(base, target.replace(/\/\*$/, ''))]];
			})
		);
	} catch {
		return {};
	}
}

/**
 * The path aliases of the package a file lives in, each as an absolute folder: the tsconfig.json
 * paths, then the aliases of its svelte.config.js, which is what the bundler resolves with.
 */
function aliases(cwd: string, file: string): Record<string, string> {
	const root = resolve(cwd, /^packages\/[^/]+/.exec(file)?.[0] ?? '.');
	const cached = known.get(root);
	if (cached) return cached;
	const map: Record<string, string> = { $lib: join(root, 'src/lib'), ...tsconfigPaths(root) };
	const config = join(root, 'svelte.config.js');
	const body = existsSync(config)
		? /alias:\s*\{([^}]*)\}/.exec(readFileSync(config, 'utf8'))
		: null;
	for (const [, key, target] of (body?.[1] ?? '').matchAll(/([$\w]+):\s*['"]([^'"]+)['"]/g))
		map[key] = resolve(root, target);
	known.set(root, map);
	return map;
}

/**
 * Where an import path points, as an absolute path without a file ending: a relative path or one
 * of the package's aliases. A package name or a framework module gives nothing.
 */
export function importTarget(cwd: string, file: string, specifier: string): string | undefined {
	const path = specifier.replace(/\.js$/, '');
	if (path.startsWith('.')) return join(dirname(resolve(cwd, file)), path);
	const map = aliases(cwd, file);
	const key = Object.keys(map).find((name) => path === name || path.startsWith(name + '/'));
	return key ? join(map[key], path.slice(key.length)) : undefined;
}

/**
 * The import paths of a written file that name no file on disk: relative paths and the package's
 * aliases are checked; a package name or a framework module is not.
 */
export function unresolvedImports(cwd: string, file: string, text: string): string[] {
	const specifiers = [...text.matchAll(statement)].map(([, specifier]) => specifier);
	return [...new Set(specifiers)].filter((specifier) => {
		const target = importTarget(cwd, file, specifier);
		return target ? !isFile(target) : false;
	});
}
