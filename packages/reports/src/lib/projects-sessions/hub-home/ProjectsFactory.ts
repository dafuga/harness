import type {
	ExplorerPartContract,
	LiveProjectPartsSnapshot
} from '../../../../../hub/src/lib/explorer/readLiveProjectParts.types';
import type { ProjectSnapshot } from '../../../../../desktop/src/models/development-tooling/Desktop.types';

export const categories = ['Pages', 'Components', 'Factories'] as const;
export type PageMeasurements = {
	sizeKB?: number;
	budgetKB?: number;
	loadSeconds?: Partial<Record<'Mac' | 'Web' | 'iPhone', number>>;
	/** Current opening time minus the previous release, in seconds. */
	changeSeconds?: number;
};

export type ProjectPart = {
	pageSpeed?: PageMeasurements;
	id: string;
	version?: string;
	title: string;
	category: (typeof categories)[number];
	status: string;
	summary: string;
	usedBy?: string[];
	image?: string;
	contract?: ExplorerPartContract & { reads?: string[]; saves?: string[] };
};

function partCategory(value: string) {
	if (value === 'factory') return 'Factories';
	return value === 'page' || value === 'pages' ? 'Pages' : 'Components';
}

function measurements(
	row: object,
	category: ProjectPart['category']
): PageMeasurements | undefined {
	if (category !== 'Pages') return;
	if (!('pageSpeed' in row) || !row.pageSpeed || typeof row.pageSpeed !== 'object') return;
	return row.pageSpeed as PageMeasurements;
}

export function catalogParts(snapshot: ProjectSnapshot): ProjectPart[] {
	return snapshot.entities
		.filter(
			(row) =>
				row.category === 'pages' ||
				row.category === 'components' ||
				row.category === 'layouts' ||
				row.kind === 'factory'
		)
		.map((row) => ({
			id: row.id,
			pageSpeed: measurements(row, partCategory(row.category)),
			version:
				!row.planned && ['page', 'component', 'layout', 'shell'].includes(row.kind)
					? (row.latestVersion ?? undefined)
					: undefined,
			title: row.title,
			category: partCategory(row.kind === 'factory' ? 'factory' : row.category),
			status: row.planned ? 'Planned' : row.verification,
			summary: row.summary
		}));
}

export function explorerParts(snapshot: LiveProjectPartsSnapshot): ProjectPart[] {
	return [...snapshot.pages, ...snapshot.components, ...snapshot.factories].map((row) => {
		const category = partCategory('kind' in row ? row.kind : 'factory');
		const image =
			'screenshots' in row ? (row.screenshots?.desktop ?? row.screenshots?.phone) : undefined;
		return {
			id: row.name,
			pageSpeed: measurements(row, category),
			title: row.name.replace(/([a-z])([A-Z])/g, '$1 $2'),
			category,
			status: row.status,
			summary: 'summary' in row ? row.summary : '',
			usedBy: row.usedBy,
			contract: row.contract,
			image:
				image && /^\/api\/explore\/screenshot\/[a-z0-9-]+\.png$/.test(image) ? image : undefined
		};
	});
}

export function filterParts(
	parts: ProjectPart[],
	category: ProjectPart['category'],
	query: string
) {
	const term = query.trim().toLowerCase();
	return parts.filter(
		(row) =>
			row.category === category &&
			[row.id, row.title, row.summary].some((value) => value.toLowerCase().includes(term))
	);
}
