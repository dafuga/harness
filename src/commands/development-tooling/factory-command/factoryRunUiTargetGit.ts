import { execFileSync } from 'node:child_process';
import { dirname } from 'node:path';
import ts from 'typescript';

export function invalidTargetApi(): never {
	throw Object.assign(new Error('Cannot verify the declared target API against the pinned plan.'), {
		code: 'INVALID_BUILD_REQUEST'
	});
}

export function localGit(root: string, ...args: string[]) {
	return execFileSync(
		'git',
		['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs', ...args],
		{
			cwd: root,
			env: {
				PATH: process.env.PATH,
				GIT_NO_LAZY_FETCH: '1',
				GIT_ALLOW_PROTOCOL: '',
				GIT_CONFIG_NOSYSTEM: '1',
				GIT_CONFIG_GLOBAL: '/dev/null'
			},
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: 5000,
			maxBuffer: 1024 * 1024
		}
	);
}

function entry(root: string, commit: string, path: string) {
	const data = localGit(root, 'ls-tree', '-z', commit, '--', path).toString();
	if (!data) return undefined;
	const tab = data.indexOf('\t');
	if (data.slice(tab + 1) !== path + '\0') invalidTargetApi();
	return data.slice(0, tab);
}

export function blobAt(root: string, commit: string, path: string) {
	const found = entry(root, commit, path);
	if (found) {
		const blob = /^100(?:644|755) blob ([a-f0-9]+)$/.exec(found)?.[1];
		return blob ?? invalidTargetApi();
	}
	// A new leaf below a symlink, file or submodule is not a new source target.
	for (let parent = dirname(path); parent !== '.'; parent = dirname(parent)) {
		const ancestor = entry(root, commit, parent);
		if (ancestor && !ancestor.startsWith('040000 tree ')) invalidTargetApi();
		if (ancestor) break;
	}
	return undefined;
}

export function blobSource(root: string, commit: string, path: string) {
	const id = blobAt(root, commit, path);
	if (!id) return undefined;
	const data = localGit(root, 'cat-file', 'blob', id);
	const text = new TextDecoder('utf-8', { fatal: true }).decode(data);
	const file = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
	if (
		(file as ts.SourceFile & { parseDiagnostics: readonly ts.Diagnostic[] }).parseDiagnostics.length
	)
		invalidTargetApi();
	return file;
}

const typePath = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z][\w.-]*\.ts$/;
function candidateName(joined: string, specifier: string) {
	if (specifier.endsWith('.ts')) return joined;
	if (/\.(?:m?js)$/.test(specifier)) return joined.replace(/\.(?:m?js)$/, '.ts');
	return joined + '.ts';
}
function siblingPath(specifier: string, fromPath: string) {
	const parts = fromPath.split('/').slice(0, -1);
	for (const segment of specifier.split('/')) {
		if (segment === '.' || segment === '') continue;
		if (segment === '..') {
			if (!parts.length) invalidTargetApi();
			parts.pop();
		} else parts.push(segment);
	}
	const candidate = candidateName(parts.join('/'), specifier);
	return typePath.test(candidate) ? candidate : undefined;
}
/** Only relative sibling type modules under src read through the pinned blob reader. */
export function typeResolver(root: string, commit: string) {
	const cache = new Map<string, ts.SourceFile | undefined>();
	const resolve = (specifier: string, fromPath: string) => {
		if (!specifier.startsWith('./') && !specifier.startsWith('../')) return undefined;
		const key = fromPath + '\0' + specifier;
		if (cache.has(key)) return cache.get(key);
		const path = siblingPath(specifier, fromPath);
		const found = path ? blobSource(root, commit, path) : undefined;
		cache.set(key, found);
		return found;
	};
	return resolve;
}
