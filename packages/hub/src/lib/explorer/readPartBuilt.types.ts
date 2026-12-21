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
	gitSnapshot?: ExploreGitSnapshot | null;
}
