// @harness-uid u_ednduaqvew
import { existsSync, readdirSync, statSync } from 'node:fs';
import { basename, dirname, join } from 'node:path';
import { ExpectedCliError } from '../../src/core/errors';
import type { PlannedAttempts, PruneHostDiskOptions } from '../prune-host-disk.types';
import { runCommand } from './runCommand';

const recreatableDirs = new Set([
	'node_modules',
	'.svelte-kit',
	'build',
	'dist',
	'output',
	'.cache'
]);

function isGitTrackedDirectory(dirPath: string): boolean {
	const tracked = runCommand('git', ['-C', dirname(dirPath), 'ls-files', '--', basename(dirPath)]);
	return tracked.ok && tracked.stdout.trim().length > 0;
}

function collectArtifactPaths(attemptDir: string): string[] {
	const results: string[] = [];
	const queue = [attemptDir];
	while (queue.length) {
		const dir = queue.pop()!;
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			if (entry.isSymbolicLink() || !entry.isDirectory() || entry.name === '.git') continue;
			const full = join(dir, entry.name);
			if (recreatableDirs.has(entry.name)) {
				if (!isGitTrackedDirectory(full)) results.push(full);
				continue;
			}
			queue.push(full);
		}
	}
	return results;
}

export function isCleanRemoteWorktree(
	worktreePath: string
): { ok: true } | { ok: false; reason: string } {
	const status = runCommand('git', ['-C', worktreePath, 'status', '--porcelain']);
	if (!status.ok) return { ok: false, reason: 'git status failed' };
	if (status.stdout.trim()) return { ok: false, reason: 'dirty working tree' };
	const stash = runCommand('git', ['-C', worktreePath, 'stash', 'list']);
	if (!stash.ok) return { ok: false, reason: 'git stash check failed' };
	if (stash.stdout.trim()) return { ok: false, reason: 'stashed changes exist' };
	const remotes = runCommand('git', [
		'-C',
		worktreePath,
		'for-each-ref',
		'--count=1',
		'refs/remotes'
	]);
	if (!remotes.ok || !remotes.stdout.trim()) {
		return { ok: false, reason: 'no remote tracking refs' };
	}
	const unpushed = runCommand('git', [
		'-C',
		worktreePath,
		'rev-list',
		'--count',
		'--branches',
		'HEAD',
		'--not',
		'--remotes'
	]);
	if (!unpushed.ok) return { ok: false, reason: 'git rev-list unpushed check failed' };
	if (unpushed.stdout.trim() !== '0') {
		return { ok: false, reason: 'unpushed commits on branch or HEAD' };
	}
	return { ok: true };
}

function scanAttemptWorktrees(
	attemptPath: string,
	reclaimedWorktrees: string[],
	skippedWorktrees: Array<{ path: string; reason: string }>
): void {
	for (const child of readdirSync(attemptPath, { withFileTypes: true })) {
		if (!child.isDirectory()) continue;
		const candidate = join(attemptPath, child.name);
		if (!existsSync(join(candidate, '.git'))) {
			if (child.name === 'workspace') reclaimedWorktrees.push(candidate);
			continue;
		}
		const verdict = isCleanRemoteWorktree(candidate);
		if (verdict.ok) reclaimedWorktrees.push(candidate);
		else skippedWorktrees.push({ path: candidate, reason: verdict.reason });
	}
}

export function planAttemptPruning(options: PruneHostDiskOptions): PlannedAttempts {
	const reclaimedArtifacts: string[] = [];
	const reclaimedWorktrees: string[] = [];
	const skippedWorktrees: Array<{ path: string; reason: string }> = [];
	let protectedAttempts = 0;
	const { attemptsDir, activeAttemptKeys = new Set(), protectedAttemptKeys = new Set() } = options;
	if (!attemptsDir || !existsSync(attemptsDir)) {
		return { reclaimedArtifacts, reclaimedWorktrees, skippedWorktrees, protectedAttempts };
	}
	for (const entry of readdirSync(attemptsDir, { withFileTypes: true })) {
		if (!entry.isDirectory()) continue;
		if (activeAttemptKeys.has(entry.name) || protectedAttemptKeys.has(entry.name)) {
			protectedAttempts++;
			continue;
		}
		const attemptPath = join(attemptsDir, entry.name);
		reclaimedArtifacts.push(...collectArtifactPaths(attemptPath));
		if (!options.artifactsOnly) {
			scanAttemptWorktrees(attemptPath, reclaimedWorktrees, skippedWorktrees);
		}
	}
	return { reclaimedArtifacts, reclaimedWorktrees, skippedWorktrees, protectedAttempts };
}

export function planReleasePruning(options: PruneHostDiskOptions): string[] {
	const { releasesDir, activeReleaseNames = new Set(), keepReleases = 5 } = options;
	if (!Number.isFinite(keepReleases) || keepReleases < 0) {
		throw new ExpectedCliError('keepReleases must be a non-negative finite number');
	}
	if (!releasesDir || !existsSync(releasesDir)) return [];
	const candidates = readdirSync(releasesDir, { withFileTypes: true })
		.filter(
			(entry) => entry.isDirectory() && !entry.name.startsWith('.') && !entry.name.endsWith('.held')
		)
		.map((entry) => {
			const full = join(releasesDir, entry.name);
			return { name: entry.name, full, mtimeMs: statSync(full).mtimeMs };
		})
		.sort((left, right) => right.mtimeMs - left.mtimeMs);
	const kept = new Set(candidates.slice(0, keepReleases).map((item) => item.name));
	return candidates
		.filter((item) => !kept.has(item.name) && !activeReleaseNames.has(item.name))
		.map((item) => item.full);
}
