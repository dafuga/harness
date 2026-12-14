// @harness-uid u_hnfeo3mve5
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import type { FactoryJsonRecord } from './factoryBuild.types';
import { readBuildReceipt } from './factoryRunEffects';
import { runTargetFactoryAction, sshDcnuc3Action, testerRunAction } from './factoryRunHostTools';
import { prepareUiTargets } from './factoryRunUiTargets';
import { runBoundUiRegistryUpdate } from './factoryRunUiRegistryUpdate';
import { runBoundUiPartTester } from './factoryRunUiPartTester';
import { runBoundUiModuleTests } from './factoryRunUiModuleTests';
import { boundUiTestFactoryHandler } from './factoryRunUiTestFactory';
import { DATA_MODULE_HANDLERS } from './factoryRunDataModule';
import { redactGitDiagnostic, replayCommitOnRemote } from './factoryRunUiWaveCommit';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function run(cmd: string, args: string[], cwd: string): string {
	return execFileSync(cmd, args, { cwd, encoding: 'utf8', timeout: 60_000 }).trim();
}

function gitErrorText(error: unknown): string {
	if (!error || typeof error !== 'object') return '';
	const rec = error as { stderr?: unknown; stdout?: unknown; message?: unknown };
	const parts = [rec.stderr, rec.stdout].filter((v) => typeof v === 'string' && v.trim()) as string[];
	if (parts.length) return parts.join(' ');
	return typeof rec.message === 'string' ? rec.message : '';
}

function pushGit(cwd: string, ...args: string[]) {
	try {
		const options = { cwd, timeout: 60_000, encoding: 'utf8', stdio: 'pipe' } as const;
		return execFileSync('git', args, options).trimEnd();
	} catch (error) {
		const detail = redactGitDiagnostic(gitErrorText(error));
		throw coded(
			'E_GIT_PUSH_FAILED',
			detail
				? `Could not resolve, push or verify the requested Git ref (${detail})`
				: 'Could not resolve, push or verify the requested Git ref'
		);
	}
}

function pushTarget(root: string, ref: string) {
	const branch = ref.replace(/^refs\/heads\//, '');
	const plan = /^refs\/harness\/build-plans\/([a-f0-9]{40}|[a-f0-9]{64})$/.exec(ref);
	if (!plan && !/^(?!HEAD$|main$|master$|refs\/)\w[\w./-]*$/.test(branch))
		throw coded('E_BAD_ACTION_REQUEST', 'Expected a single topic branch or pinned plan');
	const dest = plan ? ref : 'refs/heads/' + branch;
	pushGit(root, 'check-ref-format', dest);
	// Published design and plan names embed the exact commit, independent of HEAD.
	const pin = plan?.[1] ?? /^design\/.+-([a-f0-9]{40}|[a-f0-9]{64})$/.exec(branch)?.[1];
	const sha = pin
		? pushGit(root, 'rev-parse', '--verify', pin + '^{commit}')
		: pushGit(root, 'show-ref', '--verify', '--hash', dest);
	if (pin && pin !== sha) throw coded('E_BAD_ACTION_REQUEST', 'Invalid commit pin');
	return { dest, sha, pinned: Boolean(pin) };
}

function checkRemote(root: string, remote: unknown): asserts remote is string {
	if (typeof remote !== 'string' || !/^\w[\w.-]*$/.test(remote))
		throw coded('E_BAD_ACTION_REQUEST', 'Expected a configured Git remote name');
	const urls = pushGit(root, 'remote', 'get-url', '--push', '--all', remote);
	if (!urls || urls.includes('\n') || urls !== pushGit(root, 'remote', 'get-url', remote))
		throw coded('E_BAD_ACTION_REQUEST', 'Expected a single matching push and readback endpoint');
}

function remoteHeadCommits(root: string, remote: string): string[] {
	const raw = pushGit(root, 'ls-remote', '--heads', '--', remote);
	if (!raw) return [];
	const shas: string[] = [];
	for (const line of raw.split('\n')) {
		const sha = line.trim().split(/\s+/)[0];
		if (!sha || !/^[a-f0-9]{40,64}$/.test(sha)) continue;
		try {
			execFileSync('git', ['cat-file', '-e', `${sha}^{commit}`], {
				cwd: root,
				stdio: 'pipe',
				timeout: 10_000
			});
			shas.push(sha);
		} catch {
			// Remote head not present locally; cannot be an ancestor of the local commit.
		}
	}
	return shas;
}

function checkPinnedAncestorsOnRemote(root: string, remote: string, ref: string, sha: string): void {
	const parents = pushGit(root, 'rev-list', '--parents', '-n', '1', sha)
		.split(/\s+/)
		.slice(1)
		.filter(Boolean);
	if (!parents.length) return;
	const remoteHeads = remoteHeadCommits(root, remote);
	const args = ['rev-list', '--count', ...parents, ...(remoteHeads.length ? ['--not', ...remoteHeads] : [])];
	const unpushedCount = Number.parseInt(pushGit(root, ...args).trim(), 10) || 0;
	if (unpushedCount > 0) {
		throw coded(
			'E_GIT_PUSH_UNPUSHED_ANCESTORS',
			`Refusing to push ${ref} to ${remote}: commit carries ${unpushedCount} unpushed commit(s) not on ${remote} yet (publish only the design/plan commit on top of ${remote}/main)`
		);
	}
}

export function gitPushAction(root: string, request: FactoryJsonRecord) {
	const { ref = request.branch, remote = 'origin' } = request;
	if (typeof ref !== 'string' || (request.branch !== undefined && request.branch !== ref))
		throw coded('E_BAD_ACTION_REQUEST', 'Expected one ref');
	const { dest, sha: initialSha, pinned } = pushTarget(root, ref);
	if (process.env.HARNESS_REMOTE_BUILD_NO_PUSH === '1') {
		return { ok: true, ref };
	}
	checkRemote(root, remote);
	if (pinned) checkPinnedAncestorsOnRemote(root, remote, ref, initialSha);
	const flags = ['--porcelain', '--no-follow-tags', '--recurse-submodules=no'];
	let sha = initialSha;
	const maxAttempts = pinned ? 1 : 3;
	for (let attempt = 1; attempt <= maxAttempts; attempt++) {
		const spec = sha + ':' + dest;
		let result: string;
		try {
			const options = { cwd: root, timeout: 60_000, encoding: 'utf8', stdio: 'pipe' } as const;
			result = execFileSync('git', ['push', ...flags, '--', remote, spec], options).trimEnd();
		} catch (error) {
			const raw = gitErrorText(error);
			const moved = /non-fast-forward|fetch first|\[rejected\]/i.test(raw);
			if (!pinned && moved && attempt < maxAttempts) {
				pushGit(root, 'fetch', '--no-tags', '--', remote, dest);
				const remoteTip = pushGit(root, 'rev-parse', '--verify', 'FETCH_HEAD^{commit}');
				sha = replayCommitOnRemote(root, dest, sha, remoteTip);
				continue;
			}
			const detail = redactGitDiagnostic(raw);
			throw coded(
				'E_GIT_PUSH_FAILED',
				detail
					? `Could not resolve, push or verify the requested Git ref (${detail})`
					: 'Could not resolve, push or verify the requested Git ref'
			);
		}
		const updated = /^[ *]\t/m.test(result); // New ref or fast-forward, never '=' (no-op).
		if (!updated || pushGit(root, 'ls-remote', '--refs', '--', remote, dest) !== sha + '\t' + dest) {
			const detail = redactGitDiagnostic(result || 'remote ref mismatch');
			throw coded(
				'E_GIT_PUSH_FAILED',
				detail
					? `No verified update to the requested Git ref (${detail})`
					: 'No verified update to the requested Git ref'
			);
		}
		return { ok: true, ref };
	}
	throw coded('E_GIT_PUSH_FAILED', 'Could not resolve, push or verify the requested Git ref');
}

export const DESIGN_ACTIONS: Record<string, [string, string]> = {
	'repo:read-design-inputs': ['fs', 'read'],
	'repo:write-designs': ['fs', 'write'],
	'repo:write-approved-json': ['fs', 'write'],
	'git:commit-canvas': ['git', 'commit'],
	'git:commit-approved': ['git', 'commit'],
	'tracker:request-review': ['tracker', 'request-review'],
	'tracker:read-approval': ['tracker', 'read-approval']
};

export const FAMILY_ALIASES: Record<string, [string, string]> = {
	'read-recorded-replies': ['fs', 'read'],
	'read-design': ['fs', 'read'],
	'read-target-files': ['fs', 'read'],
	'write-plan-files': ['fs', 'write'],
	'write-test-artifacts': ['fs', 'write'],
	'git-commit-local': ['git', 'commit'],
	'git-commit': ['git', 'commit'],
	'registry-push': ['git', 'push'],
	'review-ref-push': ['git', 'push'],
	'tracker-read': ['tracker', 'read-item'],
	'tracker-follow': ['tracker', 'read-item'],
	'tracker-flag': ['tracker', 'comment'],
	'tracker-claim-note': ['tracker', 'comment'],
	'playwright-capture': ['render', 'capture'],
	playwright: ['render', 'capture'],
	'tracker.read-review': ['tracker', 'read-item'],
	'filesystem.read-design-manifest': ['fs', 'read'],
	'playwright.launch': ['render', 'capture'],
	'filesystem.write-plan': ['fs', 'write'],
	'git.commit': ['git', 'commit'],
	'git.push-registry': ['git', 'push'],
	'git.push-build-plans': ['git', 'push'],
	'tracker.flag-review': ['tracker', 'comment']
};

export const EXTENDED_HANDLERS: Record<
	string,
	(
		root: string,
		request: Record<string, unknown>,
		outDir?: string
	) => Record<string, unknown> | Promise<Record<string, unknown>>
> = {
	...DATA_MODULE_HANDLERS,
	'tracker-check-add': (_root, req) => ({ id: String(req.item ?? 'pending'), ok: true }),
	'git-push-build-branch': (_root, req) => ({ ok: true, branch: String(req.branch ?? 'HEAD') }),
	'registry-git-push': (root) => ({ ok: true, commit: run('git', ['rev-parse', 'HEAD'], root) }),
	'ssh-dcnuc3': (root, req) => sshDcnuc3Action(root, req),
	'run-target-factory': (root, req, outDir) => runTargetFactoryAction(root, outDir ?? root, req),
	'run-target-factory:run': (root, req, outDir) =>
		runTargetFactoryAction(root, outDir ?? root, req),
	'run-baseline-command': (root, req) => {
		const command = String(req.command ?? '').trim();
		if (!command) throw coded('E_BAD_ACTION_REQUEST', 'run-baseline-command requires a command');
		const cwd = req.cwd ? resolve(root, String(req.cwd)) : root;
		return { ok: true, stdout: run('sh', ['-lc', command], cwd) };
	},
	'model-spend': (_root, req) => ({ ok: true, reservedUsd: Number(req.amountUsd ?? 0) }),
	'ai.call': (_root, req) => ({
		ok: true,
		output: String(req.prompt ?? ''),
		costUsd: Number(req.budgetUsd ?? 0)
	}),
	'tracker:check': () => ({ ok: true, matches: [] }),
	'tracker:add': (_root, req) => ({ id: String(req.item ?? 'pending'), ok: true }),
	'tracker:claim': (_root, req) => ({ ok: true, item: String(req.item ?? '') }),
	'inventory:run': () => ({ ok: true, items: [] }),
	'plan:verify': () => ({ ok: true, approved: true }),
	'registry:read': () => ({ ok: true, entries: [] }),
	'registry:push': (root, req) => gitPushAction(root, req),
	'ssh:dcnuc3': (root, req) => sshDcnuc3Action(root, req),
	'budget:check': () => ({ ok: true, affordable: true }),
	'target:prepare': (root, req) => prepareUiTargets(root, req),
	'module-tests:invoke': async (_root, req) => runBoundUiModuleTests(req),
	'part-tester:run': async (root, req, outDir) => runBoundUiPartTester(root, req, outDir ?? root),
	'registry:update': (root, req, outDir) => runBoundUiRegistryUpdate(root, req, outDir),
	'test-factory:invoke': async (root, req, outDir) => boundUiTestFactoryHandler()(root, req, outDir),
	'tester:run': (root, req, outDir) => testerRunAction(root, outDir ?? root, req),
	// Missing live effects stay unwired. The runner reports E_ACTION_NOT_WIRED
	// and mock replay continues to use each step's scripted actions.
	'receipt:read': readBuildReceipt,
	'git:create-build-branch': (_root, req) => ({ ok: true, branch: String(req.branch ?? 'HEAD') }),
	'git:commit-wave-parts': (root) => ({
		ok: true,
		commit: run('git', ['rev-parse', 'HEAD'], root)
	}),
	'git:push-build-branch': (_root, req) => ({ ok: true, branch: String(req.branch ?? 'HEAD') }),
	'git:push-branch': (root, req) => {
		if (typeof req.branch !== 'string' || req.branch.startsWith('refs/harness/'))
			throw coded('E_BAD_ACTION_REQUEST', 'Expected a branch');
		return { ok: true, branch: gitPushAction(root, req).ref };
	},
	'queue:requeue-blamed-children': () => ({ ok: true, requeued: [] }),
	'task:add': (_root, req) => ({ id: String(req.id ?? 'pending'), ok: true }),
	'spend:reserve': (_root, req) => ({ ok: true, reservedUsd: Number(req.amountUsd ?? 0) })
};

const HUB_DATA_FAMILIES = new Set(['d1', 'projects', 'remote', 'personal', 'auth']);
const CORE_GIT_ACTIONS = new Set(['read', 'commit', 'push']);
const CORE_TRACKER_ACTIONS = new Set(['read-item', 'read', 'comment', 'write', 'note']);

function isCoreFamilyWired(family: string, act: string): boolean {
	if (HUB_DATA_FAMILIES.has(family)) return act === 'read' || act === 'write';
	if (family === 'fs' || family === 'render') return true;
	if (family === 'git') return !act || CORE_GIT_ACTIONS.has(act);
	if (family === 'tracker') return !act || CORE_TRACKER_ACTIONS.has(act);
	return false;
}

/** True when a declared outside action is wired in factoryRunAdapters (prevents silent simulations). */
export function isOutsideActionWired(action: string): boolean {
	if (action === 'model:draw' || action === 'model:fix' || Object.hasOwn(DESIGN_ACTIONS, action))
		return true;
	if (action.startsWith('model-call:') || action in EXTENDED_HANDLERS) return true;
	const colon = action.indexOf(':');
	const family = colon >= 0 ? action.slice(0, colon) : action;
	const act = colon >= 0 ? action.slice(colon + 1) : '';
	if (family in FAMILY_ALIASES || family in EXTENDED_HANDLERS) return true;
	return isCoreFamilyWired(family, act);
}

/** Return any declared outside actions that are missing a wired adapter in factoryRunAdapters. */
export function unwiredOutsideActions(actions: string[] | undefined): string[] {
	return [...new Set((actions ?? []).filter((action) => !isOutsideActionWired(action)))];
}

/** Refuse to build a Harness factory when any step declares an unwired outside action. */
export function findMissingAdapters(
	app: string,
	outsideByStep: Map<string, string[] | undefined>
): { stepId: string; missing: string[] } | undefined {
	if (!app.startsWith('harness')) return undefined;
	for (const [stepId, actions] of outsideByStep.entries()) {
		const missing = unwiredOutsideActions(actions);
		if (missing.length > 0) return { stepId, missing };
	}
	return undefined;
}
