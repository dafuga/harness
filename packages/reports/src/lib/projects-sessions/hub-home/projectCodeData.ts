import type { ProjectSnapshot } from '../../../../../desktop/src/models/development-tooling/Desktop.types';
import type { CodeFilterType, CodeItemKind, ProjectCodeItem } from './projectCodeData.types';
export type { CodeFilterType, CodeItemKind, ProjectCodeItem } from './projectCodeData.types';

export const CODE_FILTER_TYPES: readonly CodeFilterType[] = [
	'All',
	'Types',
	'Functions',
	'APIs',
	'Configs',
	'Services',
	'Models',
	'Dependencies',
	'Translations',
	'Styles',
	'Layouts',
	'Shells'
];

const SNAPSHOT_KIND: Partial<Record<string, CodeItemKind>> = {
	apis: 'APIs',
	functions: 'Functions',
	configs: 'Configs',
	services: 'Services',
	models: 'Models',
	layouts: 'Layouts'
};

/** @pure Map non-page/component/factory entities from a project snapshot into Code tab rows. */
export function snapshotCodeItems(snapshot?: ProjectSnapshot): ProjectCodeItem[] {
	if (!snapshot) return [];
	const rows: ProjectCodeItem[] = [];
	for (const entity of snapshot.entities) {
		const kind = SNAPSHOT_KIND[entity.category];
		if (!kind || entity.kind === 'factory') continue;
		rows.push({
			id: entity.id,
			title: entity.title,
			kind,
			summary: entity.summary
		});
	}
	return rows;
}

/** @pure Filter Code tab rows by selected type chip and search query. */
export function filterCodeItems(
	items: readonly ProjectCodeItem[],
	kind: CodeFilterType,
	query: string
): ProjectCodeItem[] {
	const term = query.trim().toLowerCase();
	return items.filter(
		(item) =>
			(kind === 'All' || item.kind === kind) &&
			(!term ||
				[item.id, item.title, item.summary].some((field) => field.toLowerCase().includes(term)))
	);
}
