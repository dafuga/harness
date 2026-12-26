import { readFileSync } from 'node:fs';
import { dirname, posix, join } from 'node:path';
import type { UnitJob } from './checkUnitProtocol.types';
import { checkGit } from './checkGit';
import { linkStyleTest, styleTest, usedFiles } from './TestFactory/styleTestLink';

function keys(path: string) {
	return path.replace(/\.[cm]?[jt]sx?$/, '').replace(/\/index$/, '');
}
function references(path: string, source: string) {
	const refs = [];
	for (const match of source.matchAll(
		/(?:from\s*|import\s*\(?\s*|require\s*\(\s*)['"]([^'"]+)['"]/g
	)) {
		const value = match[1]!;
		if (value.startsWith('.')) refs.push(posix.join(dirname(path), value));
		else if (value.startsWith('$lib/') && path.startsWith('packages/'))
			refs.push(path.split('/').slice(0, 2).join('/') + '/src/lib/' + value.slice(5));
		else if (value.startsWith('$'))
			refs.push(
				value
					.replace('$shared/', 'packages/reports/src/components/')
					.replace(/^\$(\w+)\//, 'packages/$1/src/')
			);
	}

	// Source assertions can read a page without importing it. Resolve literal paths
	// from the containing test file, workspace cwd, and repository root.
	if (
		/(?:^|\/)(?:test|tests)\//.test(path) &&
		/readFile|readText|Bun\.file|new URL|\b(?:join|resolve)\s*\(/.test(source)
	) {
		const workspace = path.match(/^packages\/[^/]+/)?.[0] ?? '';
		const literals = source.replace(/['"]\s*,\s*['"](?=[\w.-]+(?:\/|['"]))/g, '/');
		for (const match of (source + '\n' + literals).matchAll(
			/['"`]([.\w@/-]+\.[a-zA-Z0-9]+)['"`]/g
		)) {
			const value = match[1]!;
			refs.push(posix.join(dirname(path), value), posix.join(workspace, value), value);
		}
	}
	return [...new Set(refs.map(keys))];
}

export function graph(root: string, paths: string[], removed: string[] = []) {
	const names = new Map([...removed, ...paths].map((path) => [keys(path), path]));
	const imports = new Map<string, string[]>();
	for (const path of paths) {
		if (
			!/\.(?:[cm]?[jt]sx?|svelte)$/.test(path) ||
			!(
				!path.includes('/') ||
				/(^|\/)(?:test|tests|scripts|src)\//.test(path) ||
				path.startsWith('output/built-factories/')
			)
		)
			continue;
		const deps = references(path, readFileSync(join(root, path), 'utf8'));
		imports.set(
			path,
			deps.flatMap((ref) => names.get(ref) ?? [])
		);
	}
	linkOwners(root, paths, imports);
	linkStyleTest(paths, imports);
	return imports;
}
export function dependencies(imports: Map<string, string[]>, files: string[]) {
	const result = new Set(files);
	for (const file of result) for (const child of imports.get(file) ?? []) result.add(child);
	return [...result].sort();
}

export function vitestJobs(paths: string[], touched?: Set<string>): UnitJob[] {
	const tracked = new Set(paths);
	const jobs: UnitJob[] = [];
	for (const testFile of paths) {
		const match = /^((?:packages\/[^/]+\/)?)test\/.+\.test\.[cm]?[jt]sx?$/.exec(testFile);
		if (!match) continue;
		const files = [
			testFile,
			'vitest.config.ts',
			...[
				'package.json',
				'vitest.config.ts',
				'vite.config.ts',
				'svelte.config.js',
				'tsconfig.json',
				'test/setup.ts'
			].map((name) => match[1] + name)
		].filter((file) => tracked.has(file));
		if (!touched || files.some((f) => touched.has(f)))
			jobs.push({ id: 'vitest:' + testFile, testFile, files });
	}
	return jobs;
}

function consumers(imports: Map<string, string[]>, changed: string[]) {
	const reverse = new Map<string, string[]>();
	for (const [file, deps] of imports)
		for (const dep of deps) {
			const parents = reverse.get(dep) ?? [];
			parents.push(file);
			reverse.set(dep, parents);
		}
	const touched = new Set(changed);
	for (const file of touched) for (const parent of reverse.get(file) ?? []) touched.add(parent);
	return touched;
}

export function affected(root: string, jobs: UnitJob[], changed: string[]) {
	const paths = checkGit(root, ['ls-files', '-z']).split('\0').filter(Boolean);
	const imports = graph(
		root,
		paths,
		changed.filter((f) => !paths.includes(f))
	);
	const touched = consumers(imports, changed);
	const referenced = usedFiles(imports);
	const selected = jobs.filter((job) => job.files.some((f) => touched.has(f)));
	const readers = vitestJobs(paths, touched);
	const unknown = changed.some(
		(f) => !imports.has(f) && !referenced.has(f) && !jobs.some((j) => j.files.includes(f))
	);
	const found = selected.length || readers.some((job) => job.testFile !== styleTest);
	return [...(unknown || !found ? jobs : selected), ...readers];
}

const factoryOwnerPattern =
	/^(?:packages\/(?:hub|reports)\/src\/lib\/(?:factories|projects-sessions\/hub-home)\/|designs\/factories\/|output\/(?:built-factories|build-plans\/factories)\/)(\w+Factory)(?:\/|\.)/;

function recordModuleOwner(
	root: string,
	path: string,
	modules: Map<string, { files: string[]; uses: string[] }>
) {
	if (
		!path.startsWith('specification/units/') ||
		!/(?:[/.])module\./.test(path) ||
		!path.endsWith('.json')
	)
		return;
	const spec = JSON.parse(readFileSync(join(root, path), 'utf8'));
	if (spec.kind === 'module')
		modules.set(spec.id, {
			files: [path, ...spec.owns.source],
			uses: (spec.dependencies ?? []).map((d: { unit: string }) => d.unit)
		});
}

function recordFactoryOwner(path: string, factories: Map<string, string[]>) {
	const name = factoryOwnerPattern.exec(path)?.[1];
	if (!name) return;
	const list = factories.get(name) ?? [];
	list.push(path);
	factories.set(name, list);
}

function linkGroup(imports: Map<string, string[]>, files: string[], uses: string[] = []) {
	const owner = files[0]!;
	imports.set(owner, [...(imports.get(owner) ?? []), ...files.slice(1), ...uses]);
	for (const file of files.slice(1)) imports.set(file, [...(imports.get(file) ?? []), owner]);
}

// Imports reach a single file, but the test contract covers all files of that unit.
function linkOwners(root: string, paths: string[], imports: Map<string, string[]>) {
	const modules = new Map<string, { files: string[]; uses: string[] }>();
	const factories = new Map<string, string[]>();
	for (const path of paths) {
		recordModuleOwner(root, path, modules);
		recordFactoryOwner(path, factories);
	}
	const first = (id: string) => modules.get(id)?.files.slice(0, 1) ?? [];
	for (const { files, uses } of modules.values()) linkGroup(imports, files, uses.flatMap(first));
	for (const files of factories.values()) linkGroup(imports, files);
}
