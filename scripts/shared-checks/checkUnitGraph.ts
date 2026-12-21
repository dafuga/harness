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
			refs.push(path.split('/').slice(0, 2).join('/') + '/src/' + value.slice(5));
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
		if (!/\.(?:[jt]sx?|svelte)$/.test(path)) continue;
		const deps = references(path, readFileSync(join(root, path), 'utf8'));
		imports.set(
			path,
			deps.flatMap((ref) => names.get(ref) ?? [])
		);
	}
	return imports;
}
export function dependencies(imports: Map<string, string[]>, files: string[]) {
	const result = new Set(files);
	for (const file of result) for (const child of imports.get(file) ?? []) result.add(child);
	return [...result].sort();
}

export function affected(root: string, jobs: UnitJob[], changed: string[]) {
	const paths = checkGit(root, ['ls-files', '-z']).split('\0').filter(Boolean);
	const imports = graph(
		root,
		paths.filter((p) => p.startsWith('src/') || p.includes('/src/'))
	);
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
