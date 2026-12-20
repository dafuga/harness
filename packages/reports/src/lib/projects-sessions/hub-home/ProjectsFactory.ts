import type { MergedProject, PrototypeImportSummary, Review } from './prototypeReview.types';
import type { ExplorerUiPartSummary } from '../../../../../hub/src/lib/explorer/readLiveProjectParts.types';
import type {
	ExplorerPartContract,
	LiveProjectPartsSnapshot
} from '../../../../../hub/src/lib/explorer/readLiveProjectParts.types';
import type { ProjectSnapshot } from '../../../../../desktop/src/models/development-tooling/Desktop.types';

export const categories = ['Pages', 'Components', 'Factories'] as const;
export type ProjectPart = {
	id: string;
	version?: string;
	title: string;
	category: (typeof categories)[number];
	status: string;
	summary: string;
	usedBy?: string[];
	image?: string;
	published?: Review;
	contract?: ExplorerPartContract & { reads?: string[]; saves?: string[] };
};

function partCategory(value: string) {
	if (value === 'factory') return 'Factories';
	return value === 'page' || value === 'pages' ? 'Pages' : 'Components';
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

function publishedReview(row: ExplorerUiPartSummary): Review | undefined {
	const images = row.captures?.filter(
		({ path, viewport }) =>
			(viewport === 'desktop' || viewport === 'phone') &&
			row.screenshots?.[viewport] === path &&
			/^\/api\/explore\/screenshot\/[a-z0-9-]+\.png$/.test(path)
	);
	if (!images?.length) return;
	return {
		images,
		messages: [],
		consumers: row.usedBy,
		async image(target) {
			const match = images.find(
				(i) => i.sha256 === target.sha256 && i.viewport === target.viewport
			);
			if (!match) throw new Error('Unknown published image');
			const response = await fetch(match.path, { redirect: 'error', cache: 'no-store' });
			if (!response.ok || response.headers.get('content-type') !== 'image/png')
				throw new Error('Missing published image');
			const bytes = await response.arrayBuffer();
			const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
			const hex = Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
			if (bytes.byteLength !== match.bytes || hex !== match.sha256)
				throw new Error('Published image changed');
			return URL.createObjectURL(new Blob([bytes], { type: 'image/png' }));
		}
	};
}

export function explorerParts(snapshot: LiveProjectPartsSnapshot): ProjectPart[] {
	return [...snapshot.pages, ...snapshot.components, ...snapshot.factories].map((row) => {
		const image =
			'screenshots' in row ? (row.screenshots?.desktop ?? row.screenshots?.phone) : undefined;
		return {
			id: row.name,
			title: row.name.replace(/([a-z])([A-Z])/g, '$1 $2'),
			category: partCategory('kind' in row ? row.kind : 'factory'),
			status: row.status,
			summary: 'summary' in row ? row.summary : '',
			usedBy: row.usedBy,
			contract: row.contract,
			published: 'screenshots' in row ? publishedReview(row) : undefined,
			image:
				image && /^\/api\/explore\/screenshot\/[a-z0-9-]+\.png$/.test(image) ? image : undefined
		};
	});
}

export type { MergedProject };

export function partSelection(projectId: string, snapshot: ProjectSnapshot, part: ProjectPart) {
	const { branch, commit } = snapshot.revision;
	return { projectId, branch, commit, version: part.version!, part: part.id };
}

export function importSelection(projectId: string, target: PrototypeImportSummary) {
	return {
		projectId,
		branch: '',
		commit: target.revision,
		version: target.revision.slice(0, 8),
		part: target.name
	};
}

export function publishedSelection(part: ProjectPart, review: Review) {
	return {
		projectId: 'Harness',
		branch: '',
		commit: '',
		version: review.images[0].state,
		part: part.id
	};
}

function projectKey(name: string): string {
	return name
		.trim()
		.normalize('NFD')
		.replace(/\p{Diacritic}/gu, '')
		.toLowerCase();
}

export function mergeProjects(
	base: ReadonlyArray<{ id: string; name: string }>,
	imports: ReadonlyArray<PrototypeImportSummary>
): MergedProject[] {
	const merged: MergedProject[] = [];
	const byKey = new Map<string, MergedProject>();
	for (const row of base) {
		const key = projectKey(row.name);
		if (!key || byKey.has(key)) continue;
		const entry: MergedProject = { id: row.id, name: row.name, isBase: true };
		byKey.set(key, entry);
		merged.push(entry);
	}
	for (const imp of imports) {
		const key = projectKey(imp.name) || projectKey(imp.project);
		if (!key) continue;
		const existing = byKey.get(key);
		if (existing) {
			if (!existing.imported) existing.imported = imp;
			continue;
		}
		const entry: MergedProject = {
			id: 'import:' + imp.project,
			name: imp.name,
			isBase: false,
			imported: imp
		};
		byKey.set(key, entry);
		merged.push(entry);
	}
	return merged;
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
