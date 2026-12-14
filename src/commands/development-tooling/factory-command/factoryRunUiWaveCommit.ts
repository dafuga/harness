import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { FactoryJsonRecord } from './factoryBuild.types';
import { readBuildReceipt } from './factoryRunEffects';
import { uiRegistryEvidence } from './factoryRunUiRegistryUpdate';
import { companionOwnerSveltePath } from './uiComponentCompanions';
import { resolveLockedBundleSeeds } from './uiWiringBundleMerge';
import { privacyIssuesInText } from './uiWiringPrivacyCheck';
import { writeBuildReceipt } from './factoryBuildReceipt';

function coded(code: string, message: string): Error {
	return Object.assign(new Error(`${code}: ${message}`), { code });
}

function git(cwd: string, args: string[], env?: NodeJS.ProcessEnv, input?: Buffer): string {
	return execFileSync('git', args, {
		cwd,
		env,
		input,
		encoding: 'utf8',
		stdio: ['pipe', 'pipe', 'pipe'],
		timeout: 60_000
	}).trimEnd();
}

/** Redact remote URLs, filesystem .git paths, and credential tokens from Git diagnostics. */
export function redactGitDiagnostic(raw: string): string {
	const cleaned = raw
		.replace(/\b(?:https?|ssh|git):\/\/\S+/gi, '[remote]')
		.replace(/\bgit@[^\s:]+:\S+/g, '[remote]')
		.replace(/(?:\/[^\s'":]+)+\.git\b/g, '[remote]')
		.replace(/-----BEGIN [A-Z ]*PRIVATE KEY-----/g, '[REDACTED]')
		.replace(/\bMETA_API_KEY\b/g, '[REDACTED]')
		.replace(/\b(api[_-]?key\s*[:=]\s*)\S+/gi, '$1[REDACTED]')
		.replace(/\b(bearer\s+)[A-Za-z0-9._-]{6,}/gi, '$1[REDACTED]')
		.replace(/\bsk-[A-Za-z0-9_-]{8,}\b/g, '[REDACTED]')
		.replace(/\s+/g, ' ')
		.trim();
	return cleaned.length > 180 ? cleaned.slice(0, 177) + '...' : cleaned;
}

const sveltePath = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*\.svelte$/;
const companionTypesPath = /^(?:packages\/[\w-]+\/)?src\/(?:[\w-][\w.-]*\/)*[A-Za-z]\w*\.types\.ts$/;

/** Parse and validate generated wave files: `.svelte` plus optional sibling `<Name>.types.ts` in the same folder. */
export function parseWaveFiles(codeText: string): { path: string; content: string }[] {
	const parsed = JSON.parse(codeText) as { files?: unknown };
	if (!parsed || !Array.isArray(parsed.files) || !parsed.files.length)
		throw coded('E_GIT_PUSH_FAILED', 'Missing generated files for wave commit');
	const files = parsed.files.map((entry) => {
		const row = entry as { path?: unknown; content?: unknown };
		if (typeof row.path !== 'string' || typeof row.content !== 'string')
			throw coded('E_GIT_PUSH_FAILED', 'Invalid generated file path for wave commit');
		return { path: row.path, content: row.content };
	});
	const sveltePaths = new Set(files.filter((f) => sveltePath.test(f.path)).map((f) => f.path));
	for (const file of files) {
		if (sveltePaths.has(file.path)) continue;
		if (companionTypesPath.test(file.path)) {
			const owner = file.path.slice(0, -'.types.ts'.length) + '.svelte';
			if (sveltePaths.has(owner)) continue;
		}
		throw coded('E_GIT_PUSH_FAILED', 'Invalid generated file path for wave commit');
	}
	return files;
}

function commitEntriesOnParent(
	root: string,
	parent: string,
	entries: { path: string; mode: string; blob: string | null }[],
	message: string
): string {
	const dir = mkdtempSync(join(tmpdir(), 'harness-git-index-'));
	const indexFile = join(dir, 'index');
	try {
		const env = { ...process.env, GIT_INDEX_FILE: indexFile };
		git(root, ['read-tree', parent], env);
		for (const entry of entries) {
			if (entry.blob === null) {
				git(root, ['update-index', '--force-remove', '--', entry.path], env);
			} else {
				git(
					root,
					['update-index', '--add', '--cacheinfo', `${entry.mode},${entry.blob},${entry.path}`],
					env
				);
			}
		}
		const tree = git(root, ['write-tree'], env).trim();
		return git(root, ['commit-tree', tree, '-p', parent, '-m', message]).trim();
	} finally {
		rmSync(dir, { recursive: true, force: true });
	}
}

/**
 * Reapply a single non-merge commit onto remoteTip via private index plumbing.
 * Fails closed if remoteTip modified any of the same paths since merge-base.
 */
export function replayCommitOnRemote(
	root: string,
	dest: string,
	sha: string,
	remoteTip: string
): string {
	const parents = git(root, ['rev-list', '--parents', '-n', '1', sha]).trim().split(' ').slice(1);
	if (parents.length !== 1) throw coded('E_GIT_PUSH_FAILED', 'Cannot reapply merge or root commit');
	const parent = parents[0];
	const localLines = git(root, ['diff-tree', '--no-commit-id', '-r', '--raw', '-z', parent, sha])
		.split('\0')
		.filter(Boolean);
	if (!localLines.length) throw coded('E_GIT_PUSH_FAILED', 'No commit changes to reapply');
	const entries: { path: string; mode: string; blob: string | null }[] = [];
	const touched = new Set<string>();
	for (let i = 0; i < localLines.length; i += 2) {
		const meta = localLines[i].slice(1).split(' ');
		const path = localLines[i + 1];
		const status = meta[4];
		if (!path || !/^[AMD]$/.test(status))
			throw coded('E_GIT_PUSH_FAILED', 'Unsupported change status during push retry');
		touched.add(path);
		entries.push({ path, mode: meta[1], blob: status === 'D' ? null : meta[3] });
	}
	const remoteTouched = git(root, ['diff', '--name-only', '-z', `${parent}...${remoteTip}`])
		.split('\0')
		.filter(Boolean);
	if (remoteTouched.some((path) => touched.has(path)))
		throw coded('E_GIT_PUSH_FAILED', 'Remote branch modified the same files; refusing force push');
	const message = git(root, ['log', '-1', '--format=%B', sha]);
	const next = commitEntriesOnParent(root, remoteTip, entries, message || 'chore: reapply commit');
	git(root, ['update-ref', '--no-deref', dest, next, sha]);
	return next;
}

export function localBranchHash(root: string, branch: string): string | undefined {
	try {
		return git(root, ['show-ref', '--verify', '--hash', 'refs/heads/' + branch]).trim() || undefined;
	} catch {
		return undefined;
	}
}

export function hasLocalBranchRef(root: string, branch: string): boolean {
	return Boolean(localBranchHash(root, branch));
}

/** Commit verified UI wave files onto refs/heads/<branch> without touching the worktree. */
export function commitUiWaveParts(
	root: string,
	branch: string,
	bag: FactoryJsonRecord
): { commit: string; parent: string } {
	const evidence = uiRegistryEvidence(bag);
	const files = parseWaveFiles(String(bag['ui-part-code'] ?? ''));
	const targetPaths = new Set(evidence.paths);
	const lockedSeeds = resolveLockedBundleSeeds(root, bag);
	for (const file of files) {
		if (!targetPaths.has(file.path) && !companionOwnerSveltePath(file.path, targetPaths)) {
			const locked = lockedSeeds.get(file.path);
			if (!locked) throw coded('E_GIT_PUSH_FAILED', `Unexpected file in wave commit: ${file.path}`);
			if (file.content !== locked.content) {
				throw coded('E_GIT_PUSH_FAILED', `Locked building block "${file.path}" was modified`);
			}
		}
		const privacyErrs = privacyIssuesInText(file.content, file.path, { root });
		if (privacyErrs.length) throw coded('PRIVACY_VIOLATION', privacyErrs.join(' ; '));
	}
	const ref = 'refs/heads/' + branch;
	const parent = git(root, ['show-ref', '--verify', '--hash', ref]).trim();
	const entries = files.map((file) => {
		const buf = Buffer.from(file.content, 'utf8');
		const blob = git(root, ['hash-object', '-w', '--stdin'], undefined, buf).trim();
		return { path: file.path, mode: '100644', blob, sha256: createHash('sha256').update(buf).digest('hex') };
	});
	const commit = commitEntriesOnParent(
		root,
		parent,
		entries,
		`feat: land verified UI wave (${evidence.parts.join(', ')})`
	);
	git(root, ['update-ref', '--no-deref', ref, commit, parent]);
	for (const entry of entries) {
		const stored = execFileSync('git', ['cat-file', 'blob', `${commit}:${entry.path}`], {
			cwd: root,
			stdio: ['ignore', 'pipe', 'pipe']
		});
		if (createHash('sha256').update(stored).digest('hex') !== entry.sha256)
			throw coded('E_GIT_PUSH_FAILED', 'Committed wave file digest mismatch');
	}
	return { commit, parent };
}

/** Commit the completed build.json receipt onto refs/heads/<branch> before final push. */
export async function commitUiCompletedReceipt(
	root: string,
	branch: string,
	bag: FactoryJsonRecord,
	waveCommit: string
): Promise<{ commit: string }> {
	const item = String(bag.item ?? '');
	const { receipt: base } = readBuildReceipt(root, { item });
	const completed = {
		...base,
		status: 'completed',
		resumable: false,
		testFactoryPassed: true,
		waveCommit
	};
	const written = await writeBuildReceipt(root, {
		item,
		buildName: bag.buildName ?? bag.name ?? base.name,
		planPath: bag.planPath ?? base.planPath,
		planSha256: bag.planSha256 ?? base.planSha256,
		planCommit: bag.planCommit ?? base.planCommit,
		approvedPlan: bag.approvedPlan,
		branch,
		expectedCommit: waveCommit,
		receipt: completed
	});
	return { commit: written.commit };
}
