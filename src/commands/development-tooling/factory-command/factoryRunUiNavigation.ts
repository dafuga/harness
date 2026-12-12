import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { z } from 'zod';
import { navigationContracts } from './factoryUiNavigationContracts';

const oid = z.string().regex(/^(?:[a-f0-9]{40}|[a-f0-9]{64})$/);
const path = z
	.string()
	.max(512)
	.regex(/^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*\.svelte$/);
const target = z.object({ path, blob: oid });
const label = z.string().regex(/^[\w][\w .'-]{0,79}$/);
const href = z
	.string()
	.max(256)
	.regex(/^\/(?!Users\/|tmp\/|private\/|home\/)(?:[\w-]+(?:\/[\w-]+)*)?(?:\?[\w-]+=[\w-]+)?$/);
const row = z.strictObject({
	path,
	links: z
		.array(z.strictObject({ label, href }))
		.max(64)
		.refine((links) => new Set(links.map((l) => l.label)).size === links.length),
	callbacks: z.array(z.string()).max(0),
	shellControls: z.array(label).max(64)
});

export const uiNavigation = z
	.array(row)
	.max(100)
	.refine((rows) => new Set(rows.map((r) => r.path)).size === rows.length);
export type UiNavigation = z.infer<typeof uiNavigation>;

function invalid(): never {
	throw Object.assign(
		new Error('Cannot verify navigation against the pinned target and route sources.'),
		{ code: 'INVALID_BUILD_REQUEST' }
	);
}

function local(root: string, args: string[], input?: string) {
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
			input,
			stdio: ['pipe', 'pipe', 'pipe'],
			timeout: 5000,
			maxBuffer: 1024 * 1024
		}
	);
}

// Confirm the reviewed bytes are locally available, even in a partial clone.
function verifyBlobs(root: string, ids: Set<string>) {
	if (!ids.size) return;
	const data = local(root, ['cat-file', '--batch'], [...ids].join('\n') + '\n');
	let start = 0;
	for (const id of ids) {
		const end = data.indexOf(10, start);
		const [hash, kind, size] = data.toString('ascii', start, end).split(' ');
		if (hash !== id || kind !== 'blob' || !/^\d+$/.test(size)) invalid();
		start = end + 1;
		const bytes = data.subarray(start, start + Number(size));
		const digest = createHash(id.length === 64 ? 'sha256' : 'sha1')
			.update('blob ' + size + '\0')
			.update(bytes)
			.digest('hex');
		if (bytes.length !== Number(size) || digest !== id) invalid();
		start += bytes.length + 1;
	}
}

// Check the commit tree, including file modes. Local files, symlinks, replacement
// refs and paths offered by the model cannot supply navigation permissions.
function verify(root: string, commit: string, expected: Map<string, string>) {
	if (
		local(root, ['rev-parse', '--verify', commit + '^{commit}'])
			.toString()
			.trim() !== commit
	)
		invalid();
	if (!expected.size) return;
	const tree = local(root, ['ls-tree', '-z', commit, '--', ...expected.keys()]).toString();
	for (const line of tree.split('\0').slice(0, -1)) {
		const match = /^100(?:644|755) blob ([a-f0-9]+)\t(.+)$/.exec(line);
		if (!match || expected.get(match[2]) !== match[1]) invalid();
		expected.delete(match[2]);
	}
	if (expected.size) invalid();
}

/** targets is the host's readUiTargetApis result. New files have no grants. */
export function readUiNavigation(root: string, planCommit: string, targets: unknown): UiNavigation {
	try {
		const commit = oid.parse(planCommit);
		const expected = new Map<string, string>();
		const reviewed = new Set<string>();
		const rows = z
			.array(target)
			.max(100)
			.parse(targets)
			.map(({ path, blob }) => {
				const contract = navigationContracts.find((entry) => entry.path === path);
				if (expected.has(path) && expected.get(path) !== blob) invalid();
				expected.set(path, blob);
				for (const [file, id] of Object.entries(contract?.sources ?? {})) {
					if (expected.has(file) && expected.get(file) !== id) invalid();
					expected.set(file, id);
					reviewed.add(id);
				}
				return {
					path,
					links: contract?.links ?? [],
					callbacks: [],
					shellControls: contract?.shellControls ?? []
				};
			});
		verify(root, commit, expected);
		verifyBlobs(root, reviewed);
		return uiNavigation.parse(rows);
	} catch {
		return invalid();
	}
}
