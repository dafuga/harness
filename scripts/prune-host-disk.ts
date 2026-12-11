#!/usr/bin/env bun
// @harness-uid u_5cv2enyos2
/** Repeatable, safe Primary Mac pruning for finished attempts, old releases, and quiet Codex DBs. */
import { existsSync, rmSync, statfsSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { ExpectedCliError } from '../src/core/errors';
import type {
	PruneCliArgs,
	PruneHostDiskOptions,
	PruneHostDiskReport
} from './prune-host-disk.types';
import { discoverLiveSets } from './prune-host-disk/discoverLiveSets';
import { detectLocalCodexQuiet, pruneCodexDatabase } from './prune-host-disk/pruneCodex';
import { planAttemptPruning, planReleasePruning } from './prune-host-disk/pruneTargets';

export type {
	CodexPruneReport,
	CommandRunner,
	LiveSets,
	PlannedAttempts,
	PruneCliArgs,
	PruneHostDiskOptions,
	PruneHostDiskReport
} from './prune-host-disk.types';
export { detectLocalCodexQuiet } from './prune-host-disk/pruneCodex';
export { discoverLiveSets } from './prune-host-disk/discoverLiveSets';

function diskFreeBytes(path: string | undefined): number | null {
	if (!path || !existsSync(path)) return null;
	const { bavail, bsize } = statfsSync(path);
	return bavail * bsize;
}

function validateOptions(options: PruneHostDiskOptions): void {
	const { keepReleases, codexRetentionDays } = options;
	if (keepReleases !== undefined && (!Number.isFinite(keepReleases) || keepReleases < 0)) {
		throw new ExpectedCliError('keepReleases must be a non-negative finite number');
	}
	if (
		codexRetentionDays !== undefined &&
		(!Number.isFinite(codexRetentionDays) || codexRetentionDays <= 0)
	) {
		throw new ExpectedCliError('codexRetentionDays must be a positive finite number');
	}
}

export async function pruneHostDisk(options: PruneHostDiskOptions): Promise<PruneHostDiskReport> {
	validateOptions(options);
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

function readNumericFlag(
	argv: string[],
	flag: string,
	{ min, integer }: { min: number; integer: boolean }
): number | undefined {
	const index = argv.indexOf(flag);
	if (index < 0) return undefined;
	const raw = argv[index + 1];
	if (!raw || raw.startsWith('--')) throw new ExpectedCliError(`Missing numeric value for ${flag}`);
	const value = Number(raw);
	if (!Number.isFinite(value) || value < min || (integer && !Number.isInteger(value))) {
		throw new ExpectedCliError(`Invalid value "${raw}" for ${flag}`);
	}
	return value;
}

export function parseCliArgs(argv: string[]): PruneCliArgs {
	const apply = argv.includes('--apply');
	const json = argv.includes('--json');
	const artifactsOnly = argv.includes('--artifacts-only');
	const codexRetentionDays = readNumericFlag(argv, '--codex-retention-days', {
		min: 1,
		integer: false
	});
	const keepReleases = readNumericFlag(argv, '--keep-releases', { min: 0, integer: true }) ?? 5;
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
		const before =
			report.beforeFreeBytes !== null ? (report.beforeFreeBytes / gib).toFixed(2) : '?';
		const after = report.afterFreeBytes !== null ? (report.afterFreeBytes / gib).toFixed(2) : '?';
		console.log(
			`prune-host-disk (${report.apply ? 'apply' : 'dry-run'}): free ${before} GiB -> ${after} GiB | artifacts=${report.reclaimedArtifacts.length} worktrees=${report.reclaimedWorktrees.length} releases=${report.reclaimedReleases.length} skipped=${report.skippedWorktrees.length} protected=${report.protectedAttempts} codex=${report.codex.status}`
		);
	}
}

if (import.meta.main) {
	void main();
}
