import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync } from 'node:fs';
import { basename, join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import type { z } from 'zod';

const scope = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z][\w]*\.svelte$/;

export function invalidUiTarget(message: string): never {
	throw Object.assign(new Error(message), { code: 'INVALID_BUILD_REQUEST' });
}

// Read only local, literal Git objects. Do not fetch a missing partial-clone blob.
function git(root: string, ...args: string[]) {
	const flags = ['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs'];
	try {
		return execFileSync('git', [...flags, ...args], {
			cwd: root,
			env: { PATH: process.env.PATH, GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1' },
			stdio: ['ignore', 'pipe', 'pipe'],
			timeout: 5000,
			maxBuffer: 16 * 1024 * 1024
		});
	} catch {
		return invalidUiTarget('Cannot read the pinned UI plan or source tree');
	}
}

export function planSnapshot(
	root: string,
	request: { planPath: string; planCommit: string; planSha256: string }
) {
	const { planPath, planCommit, planSha256 } = request;
	// Expanding to the repository's complete commit ID rejects tags and abbreviated IDs.
	const commit = git(root, 'rev-parse', '--verify', planCommit + '^{commit}');
	if (commit.toString().trim() !== planCommit) invalidUiTarget('Expected a pinned plan commit');
	const files = new Map<string, string>();
	const tree = git(root, 'ls-tree', '-rtz', planCommit, '--', planPath, 'src', 'packages');
	for (const entry of tree.toString().split('\0')) {
		const tab = entry.indexOf('\t');
		if (tab >= 0) files.set(entry.slice(tab + 1), entry.slice(0, tab));
	}
	const blob = /^100(?:644|755) blob ([a-f0-9]+)$/.exec(files.get(planPath) ?? '')?.[1];
	if (!blob) invalidUiTarget('Missing committed plan file');
	const bytes = git(root, 'cat-file', 'blob', blob);
	if (createHash('sha256').update(bytes).digest('hex') !== planSha256)
		invalidUiTarget('Plan digest mismatch');
	return { files, bytes };
}

export function parseCommittedPlan<T>(bytes: Buffer, supplied: unknown, schema: z.ZodType<T>): T {
	let value: unknown;
	try {
		value = JSON.parse(bytes.toString());
	} catch {
		return invalidUiTarget('Invalid committed plan JSON');
	}
	const result = schema.safeParse(value);
	if (!result.success || !isDeepStrictEqual(value, supplied))
		invalidUiTarget('Committed UI plan mismatch');
	return result.data;
}

function checkPath(root: string, path: string, files: Map<string, string>) {
	if (!scope.test(path)) invalidUiTarget('Expected a scoped Svelte source path');
	let current = '';
	for (const segment of path.split('/')) {
		current = current ? current + '/' + segment : segment;
		const entry = files.get(current);
		const leaf = current === path;
		if (entry && !entry.startsWith(leaf ? '100' : '040000 tree '))
			invalidUiTarget('Invalid committed source path');
		const stats = lstatSync(join(root, current), { throwIfNoEntry: false });
		if (stats && !(leaf ? stats.isFile() : stats.isDirectory()))
			invalidUiTarget('Unsafe working tree path');
	}
}

export function resolveUiTargetFile(
	root: string,
	files: Map<string, string>,
	name: string,
	declared?: string
) {
	const filename = name + '.svelte';
	if (declared && basename(declared) !== filename)
		invalidUiTarget('Component name and path disagree');
	const matches = declared
		? [declared]
		: [...files.keys()].filter((path) => scope.test(path) && basename(path) === filename);
	if (matches.length !== 1) invalidUiTarget('Expected one exact component path');
	checkPath(root, matches[0], files);
	return matches[0];
}
