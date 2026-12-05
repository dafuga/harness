#!/usr/bin/env bun
/** Repeatable, safe Primary Mac pruning for finished attempts, old releases, and quiet Codex DBs. */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
	existsSync,
	lstatSync,
	readdirSync,
	readlinkSync,
	rmSync,
	statfsSync,
	statSync
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const recreatableDirs = new Set([
	'node_modules',
	'.svelte-kit',
	'build',
	'dist',
	'output',
	'.cache'
]);
const dayMs = 86_400_000;

export interface CodexPruneReport {
	status: 'skipped-disabled' | 'skipped-missing' | 'skipped-busy' | 'dry-run' | 'pruned';
	reason?: string;
	beforeBytes?: number;
	afterBytes?: number;
	deletedItems?: number;
	deletedTurns?: number;
}

export interface PruneHostDiskOptions {
	attemptsDir?: string;
	releasesDir?: string;
	codexDbPath?: string;
	codexRetentionDays?: number;
	keepReleases?: number;
	activeAttemptKeys?: Set<string>;
	protectedAttemptKeys?: Set<string>;
	activeReleaseNames?: Set<string>;
	codexQuiet?: () => { quiet: boolean; reason?: string };
	volumePath?: string;
	artifactsOnly?: boolean;
	apply?: boolean;
	now?: number;
}

export interface PruneHostDiskReport {
	apply: boolean;
	beforeFreeBytes: number | null;
	afterFreeBytes: number | null;
	reclaimedArtifacts: string[];
	reclaimedWorktrees: string[];
	reclaimedReleases: string[];
	skippedWorktrees: Array<{ path: string; reason: string }>;
	protectedAttempts: number;
	codex: CodexPruneReport;
}

function diskFreeBytes(path: string | undefined): number | null {
	if (!path || !existsSync(path)) return null;
	const { bavail, bsize } = statfsSync(path);
	return bavail * bsize;
}

function runCommand(
	command: string,
	args: string[],
	timeout = 15_000
): { ok: boolean; stdout: string } {
	try {
		const stdout = execFileSync(command, args, {
			encoding: 'utf8',
			timeout,
			maxBuffer: 32 * 1024 * 1024,
			stdio: ['ignore', 'pipe', 'pipe']
		});
		return { ok: true, stdout };
	} catch {
		return { ok: false, stdout: '' };
	}
}

function collectArtifactPaths(attemptDir: string): string[] {
	const results: string[] = [];
	const queue = [attemptDir];
	while (queue.length) {
		const dir = queue.pop()!;
		for (const entry of readdirSync(dir, { withFileTypes: true })) {
			const full = join(dir, entry.name);
			if (entry.isSymbolicLink() || !entry.isDirectory()) continue;
			if (entry.name === '.git') continue;
			if (recreatableDirs.has(entry.name)) {
				results.push(full);
				continue;
			}
			queue.push(full);
		}
	}
	return results;
}

function isCleanRemoteWorktree(worktreePath: string): { ok: true } | { ok: false; reason: string } {
	const status = runCommand('git', ['-C', worktreePath, 'status', '--porcelain']);
	if (!status.ok) return { ok: false, reason: 'git status failed' };
	if (status.stdout.trim()) return { ok: false, reason: 'dirty working tree' };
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

function planAttemptPruning(options: PruneHostDiskOptions) {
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
		const key = entry.name;
		if (activeAttemptKeys.has(key) || protectedAttemptKeys.has(key)) {
			protectedAttempts++;
			continue;
		}
		const attemptPath = join(attemptsDir, key);
		reclaimedArtifacts.push(...collectArtifactPaths(attemptPath));
		if (options.artifactsOnly) continue;
		for (const child of readdirSync(attemptPath, { withFileTypes: true })) {
			if (!child.isDirectory()) continue;
			const candidate = join(attemptPath, child.name);
			if (!existsSync(join(candidate, '.git'))) continue;
			const verdict = isCleanRemoteWorktree(candidate);
			if (verdict.ok) reclaimedWorktrees.push(candidate);
			else skippedWorktrees.push({ path: candidate, reason: verdict.reason });
		}
	}
	return { reclaimedArtifacts, reclaimedWorktrees, skippedWorktrees, protectedAttempts };
}

function planReleasePruning(options: PruneHostDiskOptions): string[] {
	const { releasesDir, activeReleaseNames = new Set(), keepReleases = 5 } = options;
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

	const kept = new Set(candidates.slice(0, Math.max(0, keepReleases)).map((item) => item.name));
	return candidates
		.filter((item) => !kept.has(item.name) && !activeReleaseNames.has(item.name))
		.map((item) => item.full);
}

function pruneCodexDatabase(options: PruneHostDiskOptions, now: number): CodexPruneReport {
	const { codexDbPath, codexRetentionDays, codexQuiet, apply = false } = options;
	if (!codexDbPath || !codexRetentionDays) return { status: 'skipped-disabled' };
	if (!existsSync(codexDbPath)) return { status: 'skipped-missing' };
	const quiet = codexQuiet ? codexQuiet() : detectLocalCodexQuiet(codexDbPath);
	if (!quiet.quiet) return { status: 'skipped-busy', reason: quiet.reason };

	const cutoffMs = now - codexRetentionDays * dayMs;
	const cutoffSec = Math.floor(cutoffMs / 1000);
	const beforeBytes = statSync(codexDbPath).size;
	if (!apply) {
		const db = new DatabaseSync(codexDbPath, { readOnly: true });
		try {
			const items = (
				db
					.prepare('SELECT count(*) AS n FROM thread_items WHERE created_at_ms < ?')
					.get(cutoffMs) as { n: number }
			).n;
			const turns = (
				db
					.prepare('SELECT count(*) AS n FROM thread_turns WHERE started_at < ?')
					.get(cutoffSec) as { n: number }
			).n;
			return { status: 'dry-run', beforeBytes, deletedItems: items, deletedTurns: turns };
		} finally {
			db.close();
		}
	}

	const db = new DatabaseSync(codexDbPath);
	try {
		db.exec('PRAGMA busy_timeout = 5000;');
		const deletedItems = Number(
			db.prepare('DELETE FROM thread_items WHERE created_at_ms < ?').run(cutoffMs).changes
		);
		const deletedTurns = Number(
			db.prepare('DELETE FROM thread_turns WHERE started_at < ?').run(cutoffSec).changes
		);
		const autoVacuum = (db.prepare('PRAGMA auto_vacuum').get() as { auto_vacuum?: number })
			?.auto_vacuum;
		if (autoVacuum === 2) db.exec('PRAGMA incremental_vacuum;');
		else db.exec('VACUUM;');
		db.exec('PRAGMA wal_checkpoint(TRUNCATE);');
		const afterBytes = statSync(codexDbPath).size;
		return { status: 'pruned', beforeBytes, afterBytes, deletedItems, deletedTurns };
	} finally {
		db.close();
	}
}

export async function pruneHostDisk(options: PruneHostDiskOptions): Promise<PruneHostDiskReport> {
	const apply = options.apply === true;
	const now = options.now ?? Date.now();
	const beforeFreeBytes = diskFreeBytes(
		options.volumePath ?? options.attemptsDir ?? options.codexDbPath
	);
	const attempts = planAttemptPruning(options);
	const reclaimedReleases = planReleasePruning(options);

	if (apply) {
		for (const artifact of attempts.reclaimedArtifacts) {
			rmSync(artifact, { recursive: true, force: true });
		}
		for (const worktree of attempts.reclaimedWorktrees) {
			rmSync(worktree, { recursive: true, force: true });
		}
		for (const release of reclaimedReleases) {
			rmSync(release, { recursive: true, force: true });
		}
	}

	const codex = pruneCodexDatabase(options, now);
	const afterFreeBytes = diskFreeBytes(
		options.volumePath ?? options.attemptsDir ?? options.codexDbPath
	);

	return {
		apply,
		beforeFreeBytes,
		afterFreeBytes,
		reclaimedArtifacts: attempts.reclaimedArtifacts,
		reclaimedWorktrees: attempts.reclaimedWorktrees,
		reclaimedReleases,
		skippedWorktrees: attempts.skippedWorktrees,
		protectedAttempts: attempts.protectedAttempts,
		codex
	};
}

export function detectLocalCodexQuiet(codexDbPath: string): { quiet: boolean; reason?: string } {
	const lsof = runCommand('lsof', [codexDbPath, `${codexDbPath}-wal`, `${codexDbPath}-shm`]);
	if (lsof.ok && lsof.stdout.trim()) {
		return { quiet: false, reason: 'open file handles exist on Codex thread history DB' };
	}
	const pgrep = runCommand('pgrep', ['-fal', 'codex']);
	const pids = pgrep.stdout
		.split('\n')
		.map((line) => line.trim())
		.filter(Boolean);
	if (pids.length) {
		return { quiet: false, reason: `${pids.length} Codex-related process(es) active` };
	}
	return { quiet: true };
}

function discoverLiveSets(attemptsDir: string, toolsDir: string) {
	const activeAttemptKeys = new Set<string>();
	const protectedAttemptKeys = new Set<string>();

	const runsRes = runCommand('tracker', ['runs', '--limit', '1000', '--json'], 30_000);
	if (runsRes.ok) {
		const runs = JSON.parse(runsRes.stdout) as Array<{
			item_id?: string;
			auto_token?: string;
			attempt?: number;
			state?: string;
		}>;
		for (const run of runs) {
			if (!run.item_id || !run.auto_token || run.attempt === undefined) continue;
			if (!['running', 'queued', 'verifying', 'starting'].includes(run.state ?? '')) continue;
			const key = createHash('sha256')
				.update(`${run.item_id}:${run.auto_token}:${run.attempt}`)
				.digest('hex');
			activeAttemptKeys.add(key);
		}
	}

	const tmuxRes = runCommand('tmux', ['list-panes', '-a', '-F', '#{pane_current_path}']);
	const psRes = runCommand('ps', ['-axo', 'command=']);
	for (const line of [...tmuxRes.stdout.split('\n'), ...psRes.stdout.split('\n')]) {
		for (const match of line.matchAll(/([0-9a-f]{64})/g)) {
			activeAttemptKeys.add(match[1]!);
		}
	}

	if (existsSync(attemptsDir)) {
		const dirNames = readdirSync(attemptsDir);
		for (const status of ['open', 'in_progress', 'blocked']) {
			const listRes = runCommand('tracker', ['list', '--status', status, '--json'], 30_000);
			if (!listRes.ok) continue;
			const items = JSON.parse(listRes.stdout) as Array<{
				title?: string;
				notes?: string;
				notes_log?: Array<{ text?: string }>;
			}>;
			const blob = items
				.map(
					(item) =>
						`${item.title ?? ''} ${item.notes ?? ''} ${(item.notes_log ?? []).map((n) => n.text ?? '').join(' ')}`
				)
				.join('\n');
			for (const name of dirNames) {
				if (name.length >= 12 && blob.includes(name.slice(0, 12))) {
					protectedAttemptKeys.add(name);
				}
			}
		}
	}

	const activeReleaseNames = new Set<string>();
	for (const tool of ['tracker', 'harness']) {
		const link = join(toolsDir, tool);
		if (!existsSync(link) || !lstatSync(link).isSymbolicLink()) continue;
		activeReleaseNames.add(basename(dirname(readlinkSync(link))));
	}

	return { activeAttemptKeys, protectedAttemptKeys, activeReleaseNames };
}

function parseCliArgs(argv: string[]) {
	const apply = argv.includes('--apply');
	const json = argv.includes('--json');
	const artifactsOnly = argv.includes('--artifacts-only');
	const retentionIndex = argv.indexOf('--codex-retention-days');
	const keepIndex = argv.indexOf('--keep-releases');
	const codexRetentionDays = retentionIndex >= 0 ? Number(argv[retentionIndex + 1]) : undefined;
	const keepReleases = keepIndex >= 0 ? Number(argv[keepIndex + 1]) : 5;
	return { apply, json, artifactsOnly, codexRetentionDays, keepReleases };
}

async function main() {
	const args = parseCliArgs(process.argv.slice(2));
	const home = homedir();
	const attemptsDir = join(home, '.local/state/harness/tracker-native/attempts');
	const releasesDir = join(home, '.local/state/tracker/harness-releases');
	const toolsDir = join(home, '.local/state/harness/tracker-native/tools');
	const codexDbPath = join(home, '.codex/thread_history_1.sqlite');
	const live = discoverLiveSets(attemptsDir, toolsDir);

	const report = await pruneHostDisk({
		attemptsDir,
		releasesDir,
		codexDbPath,
		codexRetentionDays: args.codexRetentionDays,
		keepReleases: args.keepReleases,
		artifactsOnly: args.artifactsOnly,
		...live,
		volumePath: attemptsDir,
		apply: args.apply
	});
	if (args.json) console.log(JSON.stringify(report, null, 2));
	else {
		const gib = 1024 ** 3;
		const before = report.beforeFreeBytes ? (report.beforeFreeBytes / gib).toFixed(2) : '?';
		const after = report.afterFreeBytes ? (report.afterFreeBytes / gib).toFixed(2) : '?';
		console.log(
			`prune-host-disk (${report.apply ? 'apply' : 'dry-run'}): free ${before} GiB -> ${after} GiB | artifacts=${report.reclaimedArtifacts.length} worktrees=${report.reclaimedWorktrees.length} releases=${report.reclaimedReleases.length} skipped=${report.skippedWorktrees.length} protected=${report.protectedAttempts} codex=${report.codex.status}`
		);
	}
}

if (import.meta.main) {
	void main();
}
