import { existsSync, readdirSync } from 'node:fs';
import { basename, join, relative, resolve } from 'node:path';
import { ExpectedCliError } from '../../../core/errors';

const SEARCH_ROOTS = [
	'packages/reports/src/built',
	'packages/hub/src/built',
	'packages/reports/src/components',
	'packages/hub/src/components'
];

function fail(reason: string): never {
	throw new ExpectedCliError(`component-sheet: ${reason}`);
}

function walkSvelte(dir: string, out: string[]): void {
	for (const entry of readdirSync(dir, { withFileTypes: true })) {
		if (entry.name === 'node_modules' || entry.name.startsWith('.')) continue;
		const path = join(dir, entry.name);
		if (entry.isDirectory()) walkSvelte(path, out);
		else if (entry.isFile() && entry.name.endsWith('.svelte')) out.push(path);
	}
}

function findComponentFiles(root: string, name: string): string[] {
	const wanted = `${name}.svelte`;
	const byRoot: string[][] = SEARCH_ROOTS.map((searchRoot) => {
		const base = join(root, searchRoot);
		if (!existsSync(base)) return [];
		const files: string[] = [];
		walkSvelte(base, files);
		return files.filter((file) => basename(file) === wanted);
	});
	const first = byRoot.find((hits) => hits.length) ?? [];
	if (first.length > 1) {
		fail(
			`ambiguous component ${name}: ${first.map((file) => relative(root, file)).join(', ')}. Pass --from.`
		);
	}
	return [...first, ...byRoot.flatMap((hits) => hits).filter((file) => !first.includes(file))];
}

/** Resolve one component name to its file, checking both built locations first. */
export function resolveComponentPath(
	root: string,
	name: string,
	from?: string
): { absPath: string; relPath: string; alsoFound: string[] } {
	if (from) {
		const absPath = resolve(root, from);
		if (!existsSync(absPath) || !absPath.endsWith('.svelte'))
			fail(`--from path is not a component file: ${from}`);
		return { absPath, relPath: relative(root, absPath), alsoFound: [] };
	}
	if (!/^[A-Z][A-Za-z0-9]*$/.test(name))
		fail(`expected a PascalCase component name, got "${name}".`);
	const [chosen, ...alsoFound] = findComponentFiles(root, name);
	if (!chosen) fail(`no component named ${name} under ${SEARCH_ROOTS.join(', ')}.`);
	return {
		absPath: chosen,
		relPath: relative(root, chosen),
		alsoFound: alsoFound.map((file) => relative(root, file))
	};
}
