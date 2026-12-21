export type TestStatusKind = 'tested' | 'failing' | 'not-tested' | 'testing';

export type TestRunRowStatus = 'tested' | 'failing' | 'testing' | 'none';

export type TestStatusBadgeVariant = 'card' | 'badge' | 'pill' | 'mini';

export interface TestStatusData {
	/** Whether tests ran on the exact version shown, are failing, are stale, or are running now. */
	readonly status: TestStatusKind;
	/** Pages and components take screenshot tests; factories and adapters take unit tests. */
	readonly visual: boolean;
	/** Short SHA of the version on screen. */
	readonly currentSha: string;
	/** Commit message of the version on screen. */
	readonly currentMessage?: string | null;
	/** Run that tested the current version, when one is recorded. */
	readonly runId?: string | number | null;
	readonly runAt?: string | null;
	readonly runDuration?: string | null;
	readonly passed?: number;
	readonly total?: number;
	/** Names of the failing tests on the current version. */
	readonly failingNames?: readonly string[];
	/** Screenshot match percent for visual parts. */
	readonly matchPercent?: number | null;
	/** Last tested short SHA when the current version has no run. */
	readonly lastTestedSha?: string | null;
	/** Commits between the last tested version and the current version. */
	readonly behindCount?: number | null;
	/** Previous version that passed, for the changed-since link. */
	readonly previousPassingSha?: string | null;
	/** Design match summary line for visual parts, when recorded. */
	readonly designMatchLabel?: string | null;
}

export interface TestRunRow {
	readonly sha: string;
	readonly message: string;
	readonly time: string;
	readonly status: TestRunRowStatus;
	readonly runId?: string | number | null;
	readonly passed?: number;
	readonly total?: number;
	readonly matchPercent?: number | null;
	readonly isCurrent?: boolean;
}

export interface TestStatusBadgeProps {
	readonly data?: TestStatusData | null;
	readonly variant?: TestStatusBadgeVariant;
	readonly loading?: boolean;
	readonly error?: string | null;
	readonly onRetry?: () => void;
	readonly onRunTests?: () => void;
	readonly onOpenRuns?: () => void;
	readonly onSeeChanges?: (fromSha: string, toSha: string) => void;
	/** Opens every screenshot case and unit test of the shown version. */
	readonly onOpenBreakdown?: () => void;
}

export interface TestRunListProps {
	readonly runs: readonly TestRunRow[];
	readonly visual?: boolean;
	readonly currentSha?: string | null;
	/** Current version status, used for the Run tests now button. */
	readonly currentStatus?: TestStatusKind | null;
	readonly loading?: boolean;
	readonly error?: string | null;
	readonly emptyText?: string;
	readonly onRetry?: () => void;
	readonly onRunTests?: () => void;
	readonly onOpenRun?: (sha: string) => void;
}
