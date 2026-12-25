// @harness-uid u_mwbdotgmsl
import { createHash } from 'node:crypto';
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
export function imports(root: string, files: string[], read: typeof pinned = pinned) {
	const allowed = new Set<string>(files);
	for (const file of files) {
		const source = read(root, file);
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

// Read a single committed tree for the page, then verify every input against its Git blob.
// This includes staged changes and avoids starting git for every nested component.
function workspaceSnapshot(root: string, paths: string[]) {
	const raw = execFileSync(
		'git',
		[
			'ls-tree',
			'-rz',
			'HEAD',
			'--',
			'packages/hub/src',
			'packages/reports/src',
			'packages/desktop/src',
			'packages/engine/src',
			...paths
		],
		{ cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }
	);
	const files = new Map<string, string>();
	for (const row of raw.split('\0')) {
		const [meta, path] = row.split('\t');
		if (path) files.set(path, meta.split(' ')[2]);
	}
	const checked = new Map<string, string>();
	function read(_root: string, file: string) {
		if (checked.has(file)) return checked.get(file)!;
		const path = resolve(root, file);
		if (!files.has(file) || !path.startsWith(root + '/') || realpathSync(path) !== path)
			throw Error('Missing local committed input: ' + file);
		const bytes = readFileSync(path);
		const digest = createHash(files.get(file)!.length === 64 ? 'sha256' : 'sha1')
			.update('blob ' + bytes.length + '\0')
			.update(bytes)
			.digest('hex');
		if (digest !== files.get(file)) throw Error('Uncommitted input: ' + file);
		checked.set(file, bytes.toString());
		return checked.get(file)!;
	}
	return { read, files };
}

export function workspaceParts(
	root: string,
	page: string,
	entry: string,
	dependencies: string[],
	roots: string[] = [entry]
) {
	const { read, files } = workspaceSnapshot(root, [entry, ...dependencies]);
	// A generated page starts at its JSON component roots, independent of the host shell.
	const pending = new Set(roots);
	const names = new Map<string, string>();
	const counts = new Map<string, number>();
	const styles = new Map<string, string[]>();
	function digest(inputs: string[]) {
		const hash = createHash('sha256');
		for (const path of [...new Set(inputs)].sort())
			hash.update(path + '\0' + read(root, path) + '\0');
		return hash.digest('hex');
	}
	for (const file of pending) {
		const assets = [file];
		for (const ref of imports(root, [file], read)) {
			if (ref === file) continue;
			if (ref.endsWith('.css')) {
				assets.push(ref);
				continue;
			}
			// Svelte rune helpers use .svelte imports but compile from .svelte.ts.
			if (!files.has(ref) && files.has(ref + '.ts')) {
				assets.push(ref + '.ts');
				continue;
			}
			if (ref.endsWith('.svelte')) pending.add(ref);
		}
		styles.set(file, assets);
		const name = file
			.split('/')
			.pop()!
			.replace(/\.svelte$/, '');
		names.set(file, name);
		counts.set(name, (counts.get(name) ?? 0) + 1);
	}
	const pageInputs = [...dependencies, ...(styles.get(entry) ?? [entry])];
	for (const dep of dependencies)
		if (dep.endsWith('.svelte'))
			for (const ref of imports(root, [dep], read)) if (ref.endsWith('.css')) pageInputs.push(ref);
	return [
		{ kind: 'page' as const, name: page, files: [entry], version: digest(pageInputs) },
		...[...names]
			.filter(([file]) => file !== entry)
			.map(([file, name]) => ({
				kind: 'component' as const,
				name:
					counts.get(name) === 1
						? name
						: name + '_' + createHash('sha256').update(file).digest('hex').slice(0, 12),
				files: [file],
				version: digest(styles.get(file)!)
			}))
	];
}
