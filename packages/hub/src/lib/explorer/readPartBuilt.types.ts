import type { ExploreGitSnapshot } from './explorerGitSnapshot';
import type { LiveProjectPartsSnapshot } from './readLiveProjectParts.types';

export type PartBuildState = 'not-built' | 'building' | 'built-matching' | 'built-differs';
export type ComparisonStatus = 'compared' | 'not-compared';

export interface PartBuildInfo {
	version: string | null;
	commit: string | null;
	branch: string | null;
	pr: number | null;
	recordedAt: string | null;
}

export interface PartBuiltChildRef {
	id: string;
	kind: 'page' | 'component' | 'factory';
	status: PartBuildState;
}

export interface PartDesignMatchRound {
	round: number;
	matchPercent: number;
	elapsedMs: number;
	targetPercent: number;
	targetMet: boolean;
	model?: string | null;
	summary?: string | null;
}

export interface PartDesignMatchSummary {
	part: string;
	model: string | null;
	targetPercent: number;
	maxRounds: number;
	status: 'matched' | 'max-rounds-reached' | 'error';
	finalMatchPercent: number;
	totalElapsedMs: number;
	recordedAt: string;
	needsReview?: boolean;
	reviewSummary?: string | null;
	manualLandCommand?: string | null;
	buildId?: string;
	planTitle?: string;
	differences?: number;
	rounds: PartDesignMatchRound[];
}

export interface PartBuiltEntry {
	id: string;
	kind: 'page' | 'component' | 'factory';
	group: string;
	status: PartBuildState;
	connected: boolean;
	connectionNote: string | null;
	build: PartBuildInfo | null;
	matchPercent: number | null;
	comparisonStatus: ComparisonStatus;
	comparisonNote: string | null;
	designMatch?: PartDesignMatchSummary | null;
	percentBuilt: number | null;
	builtParts: number | null;
	totalParts: number | null;
	stillToBuild: PartBuiltChildRef[];
}

export interface ProjectBuiltResponse {
	project: string;
	commit: string | null;
	branch: string | null;
	totalParts: number;
	builtParts: number;
	connectedParts: number;
	notConnectedParts: number;
	percentBuilt: number;
	matchPercent: number | null;
	comparisonStatus: ComparisonStatus;
	comparisonNote: string | null;
	parts: PartBuiltEntry[];
}

export interface PartComparisonRecord {
	part: string;
	matchPercent: number;
	comparedAt?: string | null;
	commit?: string | null;
}

export interface PartBuildRecord {
	part?: string;
	version?: string | null;
	commit?: string | null;
	branch?: string | null;
	pr?: number | null;
	recordedAt?: string | null;
}

export interface ReadBuiltStatusOptions {
	project: string;
	root?: string;
	snapshot: LiveProjectPartsSnapshot;
	commit?: string | null;
	branch?: string | null;
	builds?: readonly PartBuildRecord[];
	buildingParts?: readonly string[];
	comparisons?: readonly PartComparisonRecord[];
	designMatchReports?:
		| ReadonlyMap<string, PartDesignMatchSummary>
		| readonly PartDesignMatchSummary[];
	gitSnapshot?: ExploreGitSnapshot | null;
}
