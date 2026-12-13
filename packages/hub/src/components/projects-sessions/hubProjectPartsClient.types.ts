import type {
	ExplorerComponentDetail,
	ExplorerComponentSummary,
	ExplorerFactoryDetail,
	ExplorerFactorySummary,
	ExplorerPageDetail,
	ExplorerPageSummary,
	ExplorerPartKind
} from '../../routes/api/[...path]/hub-projection-service/hub-explorer-parts/hubExplorerParts.types';

export type {
	ExplorerComponentDetail,
	ExplorerComponentSummary,
	ExplorerFactoryDetail,
	ExplorerFactorySummary,
	ExplorerOverview,
	ExplorerPageDetail,
	ExplorerPageSummary,
	ExplorerPartDetail,
	ExplorerPartKind,
	ExplorerPartsData
} from '../../routes/api/[...path]/hub-projection-service/hub-explorer-parts/hubExplorerParts.types';

/** Summary DTO for one explorer section kind. */
export type ExplorerPartSummary<K extends ExplorerPartKind = ExplorerPartKind> = K extends 'pages'
	? ExplorerPageSummary
	: K extends 'components'
		? ExplorerComponentSummary
		: ExplorerFactorySummary;

/** Detail DTO for one explorer section kind. */
export type ExplorerPartDetailFor<K extends ExplorerPartKind = ExplorerPartKind> = K extends 'pages'
	? ExplorerPageDetail
	: K extends 'components'
		? ExplorerComponentDetail
		: ExplorerFactoryDetail;
