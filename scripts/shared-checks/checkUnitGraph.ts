import { readFileSync } from 'node:fs';
import { dirname, posix, join } from 'node:path';
import type { UnitJob } from './checkUnitProtocol.types';
import { checkGit } from './checkGit';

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
	return refs.map(keys);
}

export function graph(root: string, paths: string[]) {
	const names = new Map(paths.map((path) => [keys(path), path]));
	const imports = new Map<string, string[]>();
	for (const path of paths) {
		if (
			!/\.(?:[jt]sx?|svelte)$/.test(path) ||
			!(
				!path.includes('/') ||
				path.startsWith('src/') ||
				path.includes('/src/') ||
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
	return imports;
}
export function dependencies(imports: Map<string, string[]>, files: string[]) {
	const result = new Set(files);
	for (const file of result) for (const child of imports.get(file) ?? []) result.add(child);
	return [...result].sort();
}

export function affected(root: string, jobs: UnitJob[], changed: string[]) {
	const paths = checkGit(root, ['ls-files', '-z']).split('\0').filter(Boolean);
	const imports = graph(root, paths);
	const selected = jobs.filter((job) =>
		dependencies(imports, job.files).some((f) => changed.includes(f))
	);
	if (
		changed.some(
			(f) => !paths.includes(f) || (!imports.has(f) && !jobs.some((j) => j.files.includes(f)))
		)
	)
		return jobs;
	return selected.length ? selected : jobs;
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
	for (const { files, uses } of modules.values())
		linkGroup(
			imports,
			files,
			uses.flatMap((id) => modules.get(id)?.files.slice(0, 1) ?? [])
		);
	for (const files of factories.values()) linkGroup(imports, files);
}
