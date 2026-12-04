import { existsSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { expect, test } from 'vitest';
import { scanImports } from '../../../src/utils/development-tooling/scanImports';

const root = process.cwd();
const entry = 'src/cli/index.ts';
/** The reference kinds `bun build` follows and inlines when the specifier is a literal. */
const bundled = new Set(['import', 'reexport', 'dynamic-import', 'require']);
const read = (path: string) => JSON.parse(readFileSync(join(root, path), 'utf8'));
const aliases = Object.entries<string[]>(read('tsconfig.json').compilerOptions.paths).map(
	([name, [target]]) => [name.replace(/\*$/, ''), join(root, target.replace(/\*$/, ''))]
);

/** The file a path import names, tried the way the bundler resolves an extensionless path. */
function sourceFile(path: string) {
	const tries = [path, `${path}.ts`, `${path}.js`, join(path, 'index.ts'), join(path, 'index.js')];
	return tries.find((candidate) => existsSync(candidate) && statSync(candidate).isFile());
}

/** Where a specifier leads: a source file to walk on, or the package the bundle would inline. */
function importTarget(from: string, specifier: string) {
	const alias = aliases.find(([prefix]) => specifier.startsWith(prefix));
	if (alias) return { file: sourceFile(join(alias[1], specifier.slice(alias[0].length))) };
	if (specifier.startsWith('.')) return { file: sourceFile(resolve(dirname(from), specifier)) };
	if (/^(node|bun):|^bun$/.test(specifier)) return {};
	const [scope, name] = specifier.split('/');
	return { package: scope.startsWith('@') ? `${scope}/${name}` : scope };
}

/** The specifiers a source file gives the bundler: literal, and not erased with the types. */
function bundledSpecifiers(from: string) {
	if (!/\.[cm]?[jt]s$/.test(from)) return [];
	return scanImports(readFileSync(from, 'utf8'), 'ts').flatMap((reference) =>
		reference.typeOnly || !reference.specifier || !bundled.has(reference.via)
			? []
			: [reference.specifier]
	);
}

/** Each package the CLI bundle inlines, with the first source file that imports it by name. */
function bundledPackages() {
	const packages = new Map<string, string>();
	const seen = new Set([join(root, entry)]);
	const queue = [...seen];
	for (let from = queue.pop(); from; from = queue.pop()) {
		for (const specifier of bundledSpecifiers(from)) {
			const target = importTarget(from, specifier);
			if (target.package && !packages.has(target.package))
				packages.set(target.package, relative(root, from));
			if (!target.file || seen.has(target.file)) continue;
			seen.add(target.file);
			queue.push(target.file);
		}
	}
	return { packages, files: seen.size };
}

// `bun run build:cli` inlines every package a file reachable from the CLI entry imports by name.
// One the root package does not declare is there only by hoisting, and brings its own optional
// native packages with it: Vite, imported by the part renderer, failed every pull request's build
// with `Could not resolve: "lightningcss"`. A build tool is loaded when it is first used instead.
test('the CLI bundle inlines only packages the root package declares', () => {
	const manifest = read('package.json');
	const declared = new Set(Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }));
	const { packages, files } = bundledPackages();
	expect(files).toBeGreaterThan(1000);
	expect([...packages.keys()]).toEqual(expect.arrayContaining(['commander', 'typescript', 'zod']));
	const undeclared = [...packages].filter(([name]) => !declared.has(name));
	expect(undeclared.map(([name, from]) => `${name} <- ${from}`)).toEqual([]);
	expect([...packages.keys()].filter((name) => /^vite$|vite-plugin/.test(name))).toEqual([]);
});
