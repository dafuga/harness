import type { ExploreGitSnapshot } from './explorerGitSnapshot';
import type { LiveProjectPartsSnapshot } from './readLiveProjectParts.types';

export type CommitStateKind = 'latest' | 'behind' | 'branch' | 'detached';

export interface PartCommitTestResult {
	total: number;
	passed: number;
	failed: number;
	status: 'passed' | 'failed' | 'unknown';
	source: string;
}

export interface PartCommitSummary {
	sha: string;
	shortSha: string;
	message: string;
	author: string;
	time: string;
	branch: string | null;
	isMain: boolean;
	pr: number | null;
	tests: PartCommitTestResult | null;
}

export interface PartHistoryResponse {
	part: string;
	files: string[];
	currentCommit: string | null;
	state: CommitStateKind;
	behindMain: number | null;
	branch: string | null;
	pr: number | null;
	commits: PartCommitSummary[];
	nearestOnMain: PartCommitSummary | null;
	note: string | null;
}

export interface CommitFileChange {
	path: string;
	added: number;
	deleted: number;
	binary: boolean;
}

export interface CommitScreenshots {
	status: 'available' | 'none';
	message: string | null;
	before: string | null;
	after: string | null;
}

export interface CommitMeasurePoint {
	commit: string;
	recordedAt: string;
	transferBytes: number | null;
	bundleBytes: number | null;
	loadMs: number | null;
	renderMs: number | null;
	lcpMs: number | null;
}

export interface CommitMeasures {
	status: 'measured' | 'not-measured';
	message: string | null;
	sizeDeltaBytes: number | null;
	loadDeltaMs: number | null;
	before: CommitMeasurePoint | null;
	after: CommitMeasurePoint | null;
}

export interface CommitDetailResponse {
	sha: string;
	shortSha: string;
	range: boolean;
	from: string | null;
	to: string;
	part: string | null;
	onBranch: boolean;
	nearestOnMain: PartCommitSummary | null;
	note: string | null;
	message: string;
	author: string;
	time: string;
	branch: string | null;
	isMain: boolean;
	pr: number | null;
	commits: PartCommitSummary[];
	files: CommitFileChange[];
	totalAdded: number;
	totalDeleted: number;
	diff: string;
	diffTruncated: boolean;
	screenshots: CommitScreenshots;
	measures: CommitMeasures;
	tests: PartCommitTestResult | null;
}

export type ExplorerReadErrorCode =
	| 'INVALID_PART'
	| 'PART_NOT_FOUND'
	| 'INVALID_COMMIT'
	| 'COMMIT_NOT_FOUND'
	| 'INVALID_PROJECT'
	| 'PROJECT_NOT_FOUND'
	| 'GIT_UNAVAILABLE';

export type ExplorerReadResult<T> =
	| { ok: true; data: T }
	| {
			ok: false;
			code: ExplorerReadErrorCode;
			message: string;
			nearestOnMain?: PartCommitSummary | null;
	  };

export interface ReadPartHistoryInput {
	root: string;
	snapshot: LiveProjectPartsSnapshot;
	part: string;
	commit?: string | null;
	limit?: number;
	gitSnapshot?: ExploreGitSnapshot | null;
}

export interface ReadCommitDetailInput {
	root: string;
	snapshot: LiveProjectPartsSnapshot;
	sha: string;
	from?: string | null;
	to?: string | null;
	part?: string | null;
	historyDir?: string;
	gitSnapshot?: ExploreGitSnapshot | null;
}
