import type { BuildDesignMatchData, BuildDesignMatchRound } from './designMatch.types';

export type { BuildDesignMatchData, BuildDesignMatchRound };

export type CommitBranchState = 'main' | 'behind' | 'branch' | 'detached';

export type CommitPillTone = 'ok' | 'warn' | 'info' | 'neutral' | 'error';

export type BuildStatusKind =
	| 'not-built'
	| 'building'
	| 'built-match'
	| 'built-differs'
	| 'not-compared';

export type CommitBadgeVariant = 'full' | 'mini' | 'compact';

export type BuildBadgeVariant = 'card' | 'pill';

export type BuildProgressVariant = 'card' | 'inline';

export type CommitPictureStatus = 'available' | 'first-version' | 'missing' | 'non-visual';

export interface CommitSummary {
	readonly sha: string;
	readonly message: string;
	readonly why?: string | null;
	readonly author: string;
	readonly model?: string | null;
	readonly time: string;
	readonly branch: string;
	readonly prNumber?: number | null;
	readonly prUrl?: string | null;
	readonly isCurrent?: boolean;
	readonly isNewerOnMain?: boolean;
	readonly failedTestsCount?: number;
}

export interface CommitStateInfo {
	readonly state: CommitBranchState;
	readonly behindCount?: number;
	readonly branch?: string | null;
	readonly prNumber?: number | null;
	readonly prUrl?: string | null;
	readonly nearestMainSha?: string | null;
}

export interface CommitBadgeProps {
	readonly commit: CommitSummary;
	readonly stateInfo: CommitStateInfo;
	readonly variant?: CommitBadgeVariant;
	readonly onOpenHistory?: () => void;
	readonly onOpenPr?: (prNumber: number) => void;
}

export interface HistoryListProps {
	readonly commits: readonly CommitSummary[];
	readonly title?: string;
	readonly currentSha?: string | null;
	readonly comparing?: boolean;
	readonly selectedShas?: readonly string[];
	readonly emptyText?: string;
	readonly detachedNotice?: string | null;
	readonly nearestMainSha?: string | null;
	readonly onStartCompare?: () => void;
	readonly onCancelCompare?: () => void;
	readonly onSelectCommit?: (sha: string) => void;
	readonly onOpenCommit?: (sha: string) => void;
	readonly onOpenNearestMain?: (sha: string) => void;
}

export interface CommitDiffLine {
	readonly kind: 'add' | 'del' | 'context' | 'hunk';
	readonly text: string;
	readonly commitSha?: string | null;
}

export interface CommitFileChange {
	readonly path: string;
	readonly added: number;
	readonly removed: number;
	readonly lines?: readonly CommitDiffLine[] | null;
}

export interface CommitPictureHighlight {
	readonly leftPct: number;
	readonly topPct: number;
	readonly widthPct?: number;
	readonly heightPct?: number;
}

export interface CommitPicture {
	readonly src: string;
	readonly sha: string;
	readonly alt: string;
	readonly highlight?: CommitPictureHighlight | null;
}

export interface CommitPicturePair {
	readonly before?: CommitPicture | null;
	readonly after?: CommitPicture | null;
	readonly note?: string | null;
}

export interface CommitTestResult {
	readonly name: string;
	readonly passed: boolean;
	readonly detail?: string | null;
}

export interface CommitMeasureDelta {
	readonly label: string;
	readonly value: string;
	readonly delta: number | null;
	readonly unit: string;
	readonly deltaText?: string | null;
}

export interface CommitDiffData {
	readonly mode: 'single' | 'range';
	readonly partName: string;
	readonly commit: CommitSummary;
	readonly fromCommit?: CommitSummary | null;
	readonly commitsInRange?: readonly CommitSummary[];
	readonly files: readonly CommitFileChange[];
	readonly addedTotal?: number;
	readonly removedTotal?: number;
	readonly pictures?: CommitPicturePair | null;
	readonly pictureStatus?: CommitPictureStatus;
	readonly pictureNote?: string | null;
	readonly tests?: readonly CommitTestResult[];
	readonly testRunnerLabel?: string | null;
	readonly measures?: readonly CommitMeasureDelta[];
	readonly measuresNote?: string | null;
	readonly detached?: boolean;
	readonly nearestMainSha?: string | null;
	readonly previousSha?: string | null;
}

export interface CommitDiffViewProps {
	readonly data: CommitDiffData;
	readonly onOpenCommit?: (sha: string) => void;
	readonly onComparePrevious?: (fromSha: string, toSha: string) => void;
	readonly onBackToHistory?: () => void;
	readonly onOpenPr?: (prNumber: number) => void;
	readonly onOpenNearestMain?: (sha: string) => void;
}

export type BuildLocation =
	| { readonly kind: 'none' }
	| {
			readonly kind: 'branch';
			readonly branch: string;
			readonly prNumber?: number | null;
			readonly prUrl?: string | null;
			readonly sha?: string | null;
	  }
	| {
			readonly kind: 'build';
			readonly version: string;
			readonly sha?: string | null;
			readonly builtAt?: string | null;
	  }
	| { readonly kind: 'unrecorded' };

export interface BuildMissingPart {
	readonly id: string;
	readonly label: string;
	readonly kindLabel?: string | null;
	readonly status: 'not-built' | 'building';
}

export interface BuildBadgeData {
	readonly partId: string;
	readonly partLabel?: string | null;
	readonly status: BuildStatusKind;
	readonly connected?: boolean;
	readonly location?: BuildLocation | null;
	readonly visual?: boolean;
	readonly matchPercent?: number | null;
	readonly comparedLabel?: string | null;
	readonly designMatch?: BuildDesignMatchData | null;
	readonly builtPercent?: number | null;
	readonly builtCount?: number | null;
	readonly totalCount?: number | null;
	readonly missingParts?: readonly BuildMissingPart[];
	readonly canCompare?: boolean;
}

export interface BuildBadgeProps {
	readonly data: BuildBadgeData;
	readonly variant?: BuildBadgeVariant;
	readonly onOpenCompare?: (partId: string) => void;
	readonly onOpenPart?: (partId: string) => void;
	readonly onOpenPr?: (prNumber: number) => void;
}

export interface BuildProgressData {
	readonly title: string;
	readonly percent: number;
	readonly builtCount: number;
	readonly totalCount: number;
	/** Parts the running app uses, when the source tells them apart from parts that only exist. */
	readonly usedCount?: number | null;
	readonly matchPercent?: number | null;
	readonly summary?: string | null;
	readonly label?: string | null;
}

export interface BuildProgressProps {
	readonly data: BuildProgressData;
	readonly variant?: BuildProgressVariant;
}
