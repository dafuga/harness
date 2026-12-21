import type {
	BuildBadgeData,
	BuildProgressData,
	CommitDiffData,
	CommitStateInfo,
	CommitSummary
} from './commitBuild.types';

export interface PartCommitInfo {
	readonly commit: CommitSummary;
	readonly stateInfo: CommitStateInfo;
}

export interface PartHistoryData {
	readonly commits: readonly CommitSummary[];
	readonly currentSha?: string | null;
	readonly detachedNotice?: string | null;
	readonly nearestMainSha?: string | null;
}

export interface PartCommitBuildData {
	readonly commit?: PartCommitInfo | null;
	readonly build?: BuildBadgeData | null;
	readonly history?: PartHistoryData | null;
	readonly historyCount?: number | null;
}

export interface ProjectCommitBuildContext {
	readonly projectCommit?: string | null;
	readonly projectBranch?: string | null;
	readonly projectProgress?: BuildProgressData | null;
	readonly parts?: Readonly<Record<string, PartCommitBuildData>>;
	readonly platforms?: Readonly<Record<string, PartCommitBuildData>>;
	readonly loadPartHistory?: (partId: string) => Promise<PartHistoryData | null>;
	readonly loadPartDiff?: (
		partId: string,
		sha: string,
		fromSha?: string
	) => Promise<CommitDiffData | null>;
	readonly onOpenCompare?: (partId: string) => void;
	readonly onOpenPr?: (prNumber: number) => void;
	readonly onOpenNearestMain?: (partId: string, sha: string) => void;
}
