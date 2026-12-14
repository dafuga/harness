// @harness-uid u_5cv2enyos2
export interface CodexPruneReport {
	status: 'skipped-disabled' | 'skipped-missing' | 'skipped-busy' | 'dry-run' | 'pruned';
	reason?: string;
	beforeBytes?: number;
	afterBytes?: number;
	deletedItems?: number;
	deletedTurns?: number;
}

export type CommandRunner = (
	command: string,
	args: string[],
	timeout?: number
) => { ok: boolean; stdout: string };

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

export interface PlannedAttempts {
	reclaimedArtifacts: string[];
	reclaimedWorktrees: string[];
	skippedWorktrees: Array<{ path: string; reason: string }>;
	protectedAttempts: number;
}

export interface LiveSets {
	activeAttemptKeys: Set<string>;
	protectedAttemptKeys: Set<string>;
	activeReleaseNames: Set<string>;
}

export interface PruneCliArgs {
	apply: boolean;
	json: boolean;
	artifactsOnly: boolean;
	codexRetentionDays: number | undefined;
	keepReleases: number;
}
