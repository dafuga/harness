// @harness-uid u_cyfcy4yv4b
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { isDeepStrictEqual as equal } from 'node:util';
import type { FactoryJsonRecord as Row } from './factoryBuild.types';
import { readBuildReceipt } from './factoryRunEffects';

function requireMatch(condition: unknown): asserts condition {
	if (!condition)
		throw Object.assign(
			new Error('Build receipt does not match the pinned request or branch tip.'),
			{ code: 'INVALID_BUILD_REQUEST' }
		);
}

function object(value: unknown): asserts value is Row {
	requireMatch(value && typeof value === 'object' && !Array.isArray(value));
}

function oid(value: unknown): asserts value is string {
	requireMatch(typeof value === 'string' && /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/.test(value));
}

// Only local objects. Never run checkout, add, commit hooks or a partial-clone fetch.
function git(root: string, args: string[], input?: Buffer | string) {
	return execFileSync(
		'git',
		['--git-dir=.git', '--no-replace-objects', '--literal-pathspecs', ...args],
		{
			cwd: root,
			env: { ...process.env, GIT_ALLOW_PROTOCOL: '', GIT_NO_LAZY_FETCH: '1' },
			input,
			timeout: 5000,
			stdio: ['pipe', 'pipe', 'pipe'],
			maxBuffer: 8 * 1024 * 1024
		}
	);
}

function id(root: string, ...args: string[]) {
	const hash = git(root, args).toString().trim();
	oid(hash);
	return hash;
}

function readFileAt(root: string, commit: string, path: string) {
	const entry = git(root, ['ls-tree', '-z', commit, '--', path]).toString();
	const blob = /^100(?:644|755) blob ([a-f0-9]+)\t/.exec(entry)?.[1];
	oid(blob);
	requireMatch(entry.slice(entry.indexOf('\t') + 1) === path + '\0');
	return git(root, ['cat-file', 'blob', blob]);
}

/** @pure A build may cover some of the approved parts (e.g. `build app --pages`), in plan order. */
function inPlanOrder(approved: unknown, parts: unknown[]) {
	if (!Array.isArray(approved)) return false;
	const at = parts.map((p) => approved.indexOf(p));
	return at.every((i, n) => i >= 0 && (n === 0 || i > at[n - 1]));
}

// The command supplies this context after release. A plan by itself grants no approval.
function pinnedPlan(root: string, request: Row, receipt: Row) {
	const { planCommit, planPath, planSha256, approvedPlan, buildName } = request;
	oid(planCommit);
	requireMatch(receipt.from === planCommit);
	object(approvedPlan);
	requireMatch(typeof planPath === 'string' && !/[\\\0]/.test(planPath));
	requireMatch(
		planPath.split('/').every((p) => p && p !== '.' && p !== '..') &&
			planPath.endsWith('/plan.json')
	);
	requireMatch(id(root, 'rev-parse', '--verify', planCommit + '^{commit}') === planCommit);
	const bytes = readFileAt(root, planCommit, planPath);
	requireMatch(createHash('sha256').update(bytes).digest('hex') === planSha256);
	requireMatch(
		equal(JSON.parse(bytes.toString('utf8')), approvedPlan) && approvedPlan.schemaVersion === 1
	);
	requireMatch(
		typeof buildName === 'string' &&
			buildName &&
			receipt.name === buildName &&
			approvedPlan.name === buildName
	);
	requireMatch(
		Array.isArray(receipt.parts) &&
			receipt.parts.length &&
			receipt.parts.every((p) => typeof p === 'string' && p.trim())
	);
	requireMatch(inPlanOrder(approvedPlan.parts, receipt.parts));
	return { planPath, planCommit, planSha256 };
}

function verifyBase(root: string, request: Row, receipt: Row, commit: string) {
	const pin = pinnedPlan(root, request, receipt);
	requireMatch(
		receipt.planCommit === pin.planCommit &&
			receipt.planPath === pin.planPath &&
			receipt.planSha256 === pin.planSha256
	);
	git(root, ['merge-base', '--is-ancestor', pin.planCommit, commit]);
	requireMatch(equal(JSON.parse(readFileAt(root, commit, 'build.json').toString()), receipt));
}

/** Keep plain status reads compatible. Enriched continuation must identify an exact tip. */
export function readBuildReceiptAtTip(root: string, request: Row) {
	const result = readBuildReceipt(root, request);
	if (
		request.planCommit === undefined &&
		request.approvedPlan === undefined &&
		request.resume !== true
	)
		return result;
	const { receipt } = result;
	const commit = id(root, 'show-ref', '--verify', '--hash', 'refs/heads/' + receipt.branch);
	verifyBase(root, request, receipt, commit);
	return { ...result, commit, receipt: { ...receipt, commit } };
}

function checkIdentity(receipt: Row, item: string, branch: string) {
	requireMatch(
		receipt.item === item && receipt.branch === branch && receipt.requestedBranch === branch
	);
	requireMatch(receipt.mock === false && receipt.file === 'build.json');
	requireMatch(receipt.pushed === undefined && receipt.commit === undefined);
	requireMatch(!receipt.cancelled && !receipt.budgetExceeded);
}
function validateWrite(request: Row) {
	const { item, branch, receipt } = request;
	requireMatch(typeof item === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(item));
	requireMatch(
		typeof branch === 'string' && branch === 'build/' + item && request.ref === undefined
	);
	requireMatch(request.remote === undefined || request.remote === 'origin');
	object(receipt);
	checkIdentity(receipt, item, branch);
	requireMatch(typeof receipt.target === 'string' && receipt.target.trim());
	return { branch, receipt };
}

function parentOf(root: string, request: Row, receipt: Row, planCommit: string) {
	if (receipt.status === 'initial') {
		requireMatch(receipt.resumable === true && request.expectedCommit === undefined);
		requireMatch(
			['create', 'fresh', 'build', 'new', 'initial', 'fresh_build', 'new_build'].includes(
				String(receipt.mode)
			)
		);
		requireMatch(
			!git(root, ['for-each-ref', '--format=%(refname)', 'refs/remotes/origin/' + receipt.branch])
				.length
		);
		return planCommit;
	}
	const parent = request.expectedCommit;
	oid(parent);
	requireMatch(receipt.waveCommit === parent);
	const beforeWave = id(root, 'rev-parse', '--verify', parent + '^');
	requireMatch(
		readFileAt(root, beforeWave, 'build.json').equals(readFileAt(root, parent, 'build.json'))
	);
	requireMatch(
		receipt.status === 'completed' &&
			receipt.resumable === false &&
			receipt.testFactoryPassed === true
	);
	const { receipt: base } = readBuildReceipt(root, request);
	verifyBase(root, request, base, parent);
	requireMatch(['initial', 'continue', 'running', 'in-progress'].includes(String(base.status)));
	requireMatch(
		base.from === receipt.from &&
			base.target === receipt.target &&
			!base.cancelled &&
			!base.budgetExceeded
	);
	return parent;
}

function commitReceipt(root: string, parent: string, receipt: Row) {
	// Keep tree entries byte-for-byte, including non-UTF8 paths, and leave the index alone.
	const tree = git(root, ['ls-tree', '-z', parent]).toString('latin1').split('\0').filter(Boolean);
	const rest = tree.filter((e) => e.slice(e.indexOf('\t') + 1) !== 'build.json');
	requireMatch(tree.length - rest.length === (receipt.status === 'initial' ? 0 : 1));
	const bytes = Buffer.from(JSON.stringify(receipt, null, 2) + '\n');
	requireMatch(bytes.length < 1024 * 1024);
	const blob = git(root, ['hash-object', '-w', '--stdin'], bytes).toString().trim();
	oid(blob);
	rest.push('100644 blob ' + blob + '\tbuild.json');
	const next = git(root, ['mktree', '-z'], Buffer.from(rest.join('\0') + '\0', 'latin1'))
		.toString()
		.trim();
	oid(next);
	const commit = id(
		root,
		'commit-tree',
		next,
		'-p',
		parent,
		'-m',
		'chore: record ' + receipt.status + ' UI build receipt'
	);
	requireMatch(readFileAt(root, commit, 'build.json').equals(bytes));
	return commit;
}

/** Commit only build.json. The registry owns the separate pinned, verified push. */
export async function writeBuildReceipt(root: string, request: Row) {
	const { branch, receipt: input } = validateWrite(request);
	const pin = pinnedPlan(root, request, input);
	const receipt: Row = { ...input, ...pin };
	const parent = parentOf(root, request, receipt, pin.planCommit);
	const ref = 'refs/heads/' + branch;
	const checkedOut = git(root, ['worktree', 'list', '--porcelain', '-z']).toString().split('\0');
	requireMatch(!checkedOut.includes('branch ' + ref));
	const previous = receipt.status === 'initial' ? '0'.repeat(parent.length) : parent;
	const commit = commitReceipt(root, parent, receipt);
	git(root, ['update-ref', '--no-deref', ref, commit, previous]);
	requireMatch(id(root, 'show-ref', '--verify', '--hash', ref) === commit);
	requireMatch(equal(readBuildReceipt(root, request).receipt, receipt));
	return { ok: true as const, branch, commit, receipt };
}
