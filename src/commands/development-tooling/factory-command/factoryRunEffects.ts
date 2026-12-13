import { execFileSync } from 'node:child_process';

const activeStates = new Set(['initial', 'continue', 'in-progress', 'running']);
const terminalStates = new Set(['cancelled', 'failed', 'completed']);

function unavailable(): never {
	throw Object.assign(new Error('No matching live build.json on the local build branch.'), {
		code: 'RECEIPT_NOT_FOUND'
	});
}

// Use only the requested repository's local objects. Never fetch a missing
// partial-clone object, check out a branch or follow a build.json symlink.
function localGit(root: string, ...args: string[]) {
	return execFileSync('git', ['--git-dir=.git', '--no-replace-objects', ...args], {
		cwd: root,
		env: { ...process.env, GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1' },
		encoding: 'utf8',
		stdio: ['ignore', 'pipe', 'pipe'],
		timeout: 5000,
		maxBuffer: 1024 * 1024
	}).trim();
}

function committedReceipt(root: string, branch: string): Record<string, unknown> {
	try {
		const commit = localGit(root, 'show-ref', '--hash', '--verify', 'refs/heads/' + branch);
		const entry = localGit(root, 'ls-tree', commit, '--', 'build.json');
		const blob = /^100(?:644|755) blob ([a-f0-9]+)\tbuild\.json$/.exec(entry)?.[1];
		if (!blob) return unavailable();
		const data: unknown = JSON.parse(localGit(root, 'cat-file', 'blob', blob));
		if (!data || typeof data !== 'object' || Array.isArray(data)) return unavailable();
		return data as Record<string, unknown>;
	} catch {
		return unavailable();
	}
}

function matchesBranch(receipt: Record<string, unknown>, branch: string, requested: unknown) {
	if (receipt.branch !== branch) return false;
	if (receipt.requestedBranch !== undefined && receipt.requestedBranch !== branch) return false;
	// validate-build-request forwards the source ref in the branch field.
	if (requested === undefined || requested === branch) return true;
	return (
		typeof requested === 'string' &&
		!!requested.trim() &&
		!requested.startsWith('build/') &&
		requested === receipt.from
	);
}

function validateReceiptState(receipt: Record<string, unknown>) {
	const { status, resumable } = receipt;
	if (typeof status !== 'string') unavailable();
	if (terminalStates.has(status)) return;
	if (!activeStates.has(status)) unavailable();
	// The generated validator assumes every nonterminal receipt can resume.
	if (resumable !== undefined && resumable !== true) {
		throw Object.assign(new Error('Build receipt does not allow continuation.'), {
			code: 'INVALID_BUILD_REQUEST'
		});
	}
}

/** Preserve cancellation, budget and terminal state for the request validator. */
export function readBuildReceipt(root: string, request: Record<string, unknown>) {
	const { item } = request;
	if (typeof item !== 'string' || !/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item)) {
		throw Object.assign(new Error('receipt:read requires a valid build item.'), {
			code: 'E_BAD_ACTION_REQUEST'
		});
	}
	const branch = 'build/' + item;
	const receipt = committedReceipt(root, branch);
	if (receipt.item !== item || receipt.mock !== false || receipt.file !== 'build.json')
		return unavailable();
	if (!matchesBranch(receipt, branch, request.branch)) return unavailable();
	validateReceiptState(receipt);
	return { ok: true, receipt };
}

/** True when the local build branch for this item already exists (never fetches). */
export function hasLocalBuildBranch(root: string, item: string): boolean {
	if (!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item)) return false;
	try {
		localGit(root, 'show-ref', '--verify', '--quiet', 'refs/heads/build/' + item);
		return true;
	} catch {
		return false;
	}
}
