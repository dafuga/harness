import { execFileSync } from 'node:child_process';
import { readFileSync, realpathSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';

/** Reads a file only when it matches the commit. */
export function pinned(root: string, file: string) {
	const path = resolve(root, file);
	if (!path.startsWith(root + '/') || realpathSync(path) !== path)
		throw Error('Expected a local file');
	const bytes = execFileSync('git', ['show', 'HEAD:' + relative(root, path)], {
		cwd: root,
		maxBuffer: 4 * 1024 * 1024
	});
	if (!bytes.equals(readFileSync(path))) throw Error('Uncommitted input: ' + file);
	return bytes.toString();
}

/** The given files and the styles and components they import directly. */
export function imports(root: string, files: string[]) {
	const allowed = new Set<string>(files);
	for (const file of files) {
		const source = pinned(root, file);
		for (const m of source.matchAll(
			/^\s*import\s+(?:[^'"]+\s+from\s+)?['"]([^'"]+\.(?:css|svelte))['"];?/gm
		)) {
			const ref = m[1];
			const path = ref.startsWith('$desktop/')
				? resolve(root, 'packages/desktop/src', ref.slice(9))
				: ref.startsWith('$shared/')
					? resolve(root, 'packages/reports/src/components', ref.slice(8))
					: ref.startsWith('$reports/')
						? resolve(root, 'packages/reports/src', ref.slice(9))
						: resolve(root, dirname(file), ref);
			allowed.add(relative(root, path));
		}
	}
	return allowed;
}
