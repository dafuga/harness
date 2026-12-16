// @harness-uid u_kw7hf3onif
import { createHash } from 'node:crypto';
import {
	constants,
	copyFileSync,
	lstatSync,
	mkdirSync,
	mkdtempSync,
	readFileSync,
	realpathSync,
	renameSync,
	rmSync,
	writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { GitAdapter } from '../../../adapters/git-source-history/GitAdapter';

function refuse(message: string, code = 'E_BAD_ACTION_REQUEST'): never {
	throw Object.assign(new Error(message), { code });
}

function contained(base: string, path: string) {
	const rel = relative(base, path);
	return rel.length > 0 && rel !== '..' && !rel.startsWith('..' + sep) && !isAbsolute(rel);
}

function outputPath(root: string, files: string, raw: unknown, run: string = dirname(files)) {
	if (
		typeof raw !== 'string' ||
		!raw.trim() ||
		raw.split(/[\\/]/).some((part) => part === '..' || part.toLowerCase() === '.git')
	)
		refuse('Expected a file under the run folder', 'E_PATH_OUTSIDE');
	const path = resolve(files, raw);
	if (!contained(files, path)) refuse('Path leaves the run folder', 'E_PATH_OUTSIDE');
	// Check the run directory itself and every component below the trusted checkout.
	// Outside the checkout, start at the run folder's parent: system folders above it may be links.
	const base = contained(root, files) ? root : dirname(run);
	checkComponents(base, path);
	return path;
}

function checkComponents(base: string, path: string) {
	let current = base;
	for (const part of relative(base, path).split(sep)) {
		if (part.toLowerCase() === '.git') refuse('Not an output folder', 'E_PATH_OUTSIDE');
		current = join(current, part);
		const stat = lstatSync(current, { throwIfNoEntry: false });
		if (!stat) continue;
		if (current === path ? !stat.isFile() || stat.nlink !== 1 : !stat.isDirectory())
			refuse('Expected a plain file and unlinked directories', 'E_PATH_OUTSIDE');
	}
}

function digest(bytes: string | Buffer) {
	return createHash('sha256').update(bytes).digest('hex');
}

/**
 * One host adapter owns one run. A leftover file, even at the same path, is not a write.
 * `files` defaults to `<run>/files`; a caller writing straight into the run folder names it.
 */
export function runArtifacts(root: string, files: string, run: string = dirname(files)) {
	const writes = new Map<string, string>();
	return {
		write(raw: unknown, bytes: string | Buffer) {
			const path = outputPath(root, files, raw, run);
			mkdirSync(dirname(path), { recursive: true });
			writeFileSync(path, bytes);
			writes.set(path, digest(bytes));
			return { ok: true, path };
		},
		async commit(request: Record<string, unknown>) {
			if (!Array.isArray(request.paths) || !request.paths.length)
				refuse('Missing factory commit paths');
			const entries = new Map<string, Buffer>();
			for (const raw of request.paths) {
				const path = outputPath(root, files, raw, run);
				if (!contained(root, path) || !writes.has(path)) refuse('Not an output of this run');
				const name = relative(root, path);
				if (entries.has(name)) refuse('Duplicate factory commit path');
				const bytes = readFileSync(path);
				if (digest(bytes) !== writes.get(path)) refuse('Factory output changed since write');
				entries.set(name, bytes);
			}
			return commitOutputs(new GitAdapter(root), entries, request);
		}
	};
}

async function currentBranch(git: GitAdapter, request: Record<string, unknown>) {
	const branch = await git.attempt(['symbolic-ref', '--quiet', 'HEAD']);
	if (!branch?.startsWith('refs/heads/')) refuse('A named branch is required');
	for (const key of ['branch', 'ref']) {
		if (!Object.hasOwn(request, key)) continue;
		const asked = request[key];
		if (asked !== branch && asked !== branch.slice('refs/heads/'.length))
			refuse('Factory commit branch does not match the checkout');
	}
	return branch;
}

// Construct a tree from the branch tip and only the recorded bytes. Git pathspecs,
// working tree filters and previously staged files cannot contribute other content.
async function outputTree(git: GitAdapter, parent: string, entries: Map<string, Buffer>) {
	const scratch = mkdtempSync(join(tmpdir(), 'factory-commit-'));
	const env = { GIT_INDEX_FILE: join(scratch, 'index') };
	try {
		await git.run(['read-tree', parent], { env });
		for (const [path, input] of entries) {
			const blob = await git.run(['hash-object', '-w', '--stdin'], { input });
			await git.run(['update-index', '--add', '--cacheinfo', '100644', blob, path], { env });
		}
		return await git.run(['write-tree'], { env });
	} finally {
		rmSync(scratch, { recursive: true, force: true });
	}
}

async function commitOutputs(
	git: GitAdapter,
	entries: Map<string, Buffer>,
	request: Record<string, unknown>
) {
	if (process.env.GIT_DIR || process.env.GIT_WORK_TREE || process.env.GIT_INDEX_FILE)
		refuse('A redirected Git worktree or index cannot identify the factory checkout');
	const top = await git.run(['rev-parse', '--show-toplevel']);
	if (realpathSync(top) !== realpathSync(git.root)) refuse('Expected the repository root');
	const branch = await currentBranch(git, request);
	const parent = await git.run(['rev-parse', '--verify', branch]);
	const paths = [...entries.keys()];
	await git.run(['--literal-pathspecs', 'diff', '--cached', '--quiet', parent, '--', ...paths]);
	const tree = await outputTree(git, parent, entries);
	if (tree === (await git.run(['rev-parse', parent + '^{tree}'])))
		refuse('No changed factory output');
	const message = String(request.message ?? 'factory run');
	const commit = await git.run(['commit-tree', tree, '-p', parent, '-m', message]);
	for (const [path, expected] of entries) {
		const actual = await git.bytes(['cat-file', 'blob', commit + ':' + path]);
		if (!actual.equals(expected)) refuse('Factory commit did not preserve the written bytes');
	}
	await publishCommit(git, { branch, parent, commit }, paths);
	return { commit };
}

// Prepare the checkout index while holding Git's normal lock. The new branch tip
// becomes visible only after the replacement index and the blob checks succeed.
async function publishCommit(
	git: GitAdapter,
	{ branch, parent, commit }: Record<'branch' | 'parent' | 'commit', string>,
	paths: string[]
) {
	const index = resolve(git.root, await git.run(['rev-parse', '--git-path', 'index']));
	const lock = index + '.lock';
	copyFileSync(index, lock, constants.COPYFILE_EXCL);
	let installed = false;
	try {
		const env = { GIT_INDEX_FILE: lock };
		await git.run(['--literal-pathspecs', 'diff', '--cached', '--quiet', parent, '--', ...paths], {
			env
		});
		await git.run(['--literal-pathspecs', 'reset', '-q', commit, '--', ...paths], { env });
		await currentBranch(git, { branch });
		await git.run(['update-ref', branch, commit, parent]);
		renameSync(lock, index);
		installed = true;
	} finally {
		if (!installed) rmSync(lock, { force: true });
	}
}
