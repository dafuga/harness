// @harness-uid u_kw7hf3onif
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { lstatSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { z } from 'zod';
import { ExpectedCliError } from '../../../core/errors';

const text = z.string().trim().min(1).max(2048);
const source = z.string().regex(/^(?:[\w-][\w.-]*\/)*[A-Za-z]\w*\.svelte$/);
const schema = z.strictObject({
	page: text,
	appRoot: z.string().regex(/^(?:packages\/[\w-]+\/)?src$/),
	routePath: z
		.string()
		.regex(/^(?:packages\/[\w-]+\/)?src\/routes\/(?:[\w()[\].=-]+\/)*\+page\.svelte$/)
		.nullable(),
	entryPath: source,
	targetPaths: z.array(source).min(1).max(100),
	mount: text,
	dataNeeds: text,
	actions: z.array(text).max(64),
	gaps: z.array(text).max(64)
});

export type ApplicationScope = z.infer<typeof schema>;

function invalid(reason: string): never {
	throw new ExpectedCliError('Invalid applicationScope: ' + reason);
}

// Resolve tracked paths in the caller's checkout, never the isolated CLI or a remote.
function snapshot(root: string, appRoot: string) {
	const entries = new Map<string, string>();
	try {
		const raw = execFileSync(
			'git',
			['--no-replace-objects', '--literal-pathspecs', 'ls-tree', '-rtz', 'HEAD', '--', appRoot],
			{
				cwd: root,
				env: { PATH: process.env.PATH, GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1' },
				stdio: ['ignore', 'pipe', 'pipe'],
				encoding: 'utf8',
				timeout: 5000,
				maxBuffer: 16 * 1024 * 1024
			}
		);
		for (const line of raw.split('\0')) {
			const tab = line.indexOf('\t');
			if (tab > 0) entries.set(line.slice(tab + 1), line.slice(0, tab));
		}
	} catch {
		invalid('cannot verify application tree');
	}
	return entries;
}

function checkParents(root: string, file: string) {
	let path = root;
	for (const part of dirname(file).split('/')) {
		path = join(path, part);
		if (!lstatSync(path, { throwIfNoEntry: false })?.isDirectory())
			invalid('missing or unsafe parent directory');
	}
}

function checkSource(root: string, entries: Map<string, string>, file: string, proposed = false) {
	checkParents(root, file);
	const entry = entries.get(file);
	const path = join(root, file);
	const stat = lstatSync(path, { throwIfNoEntry: false });
	if (proposed && !entry && !stat && entries.get(dirname(file))?.startsWith('040000 tree ')) return;
	if (!entry || !stat?.isFile()) invalid('expected a tracked regular source file');
	checkBlob(entry, path);
}

function checkBlob(entry: string, path: string) {
	const oid = /^100(?:644|755) blob ([a-f0-9]+)$/.exec(entry)?.[1];
	if (!oid) invalid('expected a regular source blob');
	const bytes = readFileSync(path);
	const hash = createHash(oid.length === 40 ? 'sha1' : 'sha256')
		.update('blob ' + bytes.length + '\0')
		.update(bytes)
		.digest('hex');
	if (hash !== oid) invalid('source differs from HEAD');
}

function parseScope(input: Record<string, unknown>) {
	const parsed = schema.safeParse(input.applicationScope);
	if (!parsed.success)
		invalid('expected a page, app root, route, entry, targets and page requirements');
	const scope = parsed.data;
	const { page } = scope;
	if (
		page !== (input['target name'] ?? input.name) ||
		(input.name !== undefined && input.name !== page)
	)
		invalid('wrong page');
	return scope;
}

export function verifyPlanScope(name: string, root: string, input?: Record<string, unknown>) {
	if (name !== 'UIPlanFactory' || input?.applicationScope === undefined) return undefined;
	const scope = parseScope(input);
	const { appRoot, entryPath, routePath, targetPaths } = scope;
	const claimed = routePath === null ? [entryPath] : [entryPath, routePath];
	const paths = [...claimed, ...targetPaths];
	if (
		new Set(paths.map((path) => path.toLowerCase())).size !== paths.length ||
		paths.some(
			(path) =>
				!path.startsWith(appRoot + '/') ||
				path.split('/').some((part) => part === '.' || part === '..')
		)
	)
		invalid('distinct in-app paths required');
	const entries = snapshot(root, appRoot);
	for (const file of claimed) checkSource(root, entries, file);
	for (const file of targetPaths) checkSource(root, entries, file, true);
	return {
		scope,
		checkShared(file: string) {
			if (
				!source.safeParse(file).success ||
				!file.startsWith(appRoot + '/') ||
				paths.includes(file)
			)
				invalid('unrelated shared path');
			checkSource(root, entries, file);
		}
	};
}
