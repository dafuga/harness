import type {
	ExplorerOverview,
	ExplorerPartDetailFor,
	ExplorerPartKind,
	ExplorerPartSummary
} from '../../components/projects-sessions/hubProjectPartsClient.types';

export interface ProjectPartsOverviewResult {
	commit: string;
	overview: ExplorerOverview;
}

export interface ProjectPartsListResult<K extends ExplorerPartKind = ExplorerPartKind> {
	commit: string;
	kind: K;
	items: ExplorerPartSummary<K>[];
}

export interface ProjectPartDetailResult<K extends ExplorerPartKind = ExplorerPartKind> {
	commit: string;
	kind: K;
	detail: ExplorerPartDetailFor<K>;
}

export interface ProjectPartsDataModule {
	overview(projectId: string, commit?: string | null): Promise<ProjectPartsOverviewResult>;
	list<K extends ExplorerPartKind>(
		projectId: string,
		kind: K,
		commit?: string | null
	): Promise<ProjectPartsListResult<K>>;
	detail<K extends ExplorerPartKind>(
		projectId: string,
		kind: K,
		partId: string,
		commit?: string | null
	): Promise<ProjectPartDetailResult<K>>;
}
