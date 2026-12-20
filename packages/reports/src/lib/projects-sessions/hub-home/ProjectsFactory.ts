import { initialProjectPlans } from './PlansFactory';
import { mergeProjects } from './prototypeReview';
import type { HomeView } from '../../../components/projects-sessions/hub-home/hubHomeView.types';
import type { PrototypeImportSummary, Review } from './prototypeReview.types';
import type { ExplorerUiPartSummary } from '../../../../../hub/src/lib/explorer/readLiveProjectParts.types';
import type {
	ExplorerPartContract,
	LiveProjectPartsSnapshot
} from '../../../../../hub/src/lib/explorer/readLiveProjectParts.types';
import type { ProjectSnapshot } from '../../../../../desktop/src/models/development-tooling/Desktop.types';

export const categories = ['Pages', 'Components', 'Factories'] as const;
export type ProjectPart = {
	work?: { running: number; queued: number };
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
			(viewport === 'desktop' || viewport === 'phone' || viewport === 'tablet') &&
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

export function filterParts(
	parts: ProjectPart[],
	category: ProjectPart['category'],
	query: string,
	onlyWork = false
) {
	const term = query.trim().toLowerCase();
	return parts.filter(
		(row) =>
			row.category === category &&
			(!onlyWork || !!row.work) &&
			[row.id, row.title, row.summary].some((value) => value.toLowerCase().includes(term))
	);
}

function baseChoices(view: HomeView, catalog: boolean) {
	const linked: { id: string; name: string }[] =
		(view.native ? view.native.projects : view.projects) ?? [];
	const names = new Set(linked.map((row) => row.name.trim().toLowerCase()));
	if (catalog) names.add('harness');
	const overview = view.overview?.status === 'ready' ? view.overview : view.trackerProjects;
	const cards = overview?.projects ?? [];
	const work = new Map(cards.map((card) => [card.agent, card.counts]));
	const directory =
		view.projectDirectory ??
		cards.map(({ agent, state }) => ({ name: agent, state, needsYou: undefined }));
	const rows = [
		...(catalog
			? [{ key: 'catalog', label: 'Harness', project: undefined, tracker: undefined }]
			: []),
		...linked.map((project) => ({
			key: 'project:' + project.id,
			label:
				catalog && project.name.trim().toLowerCase() === 'harness'
					? project.name + (view.native ? ' · Native' : ' · Shared')
					: project.name,
			project,
			tracker: undefined
		})),
		...directory.map((row) => ({
			key: 'tracker:' + row.name,
			project: undefined,
			label: names.has(row.name.trim().toLowerCase()) ? row.name + ' · Tracker' : row.name,
			tracker: { ...row, counts: work.get(row.name) }
		}))
	];
	return rows;
}
export function projectChoices(
	view: HomeView,
	catalog: boolean,
	imports: PrototypeImportSummary[] = []
) {
	const rows = baseChoices(view, catalog);
	const plans = initialProjectPlans(imports);
	const merged = mergeProjects(
		rows.map((row) => ({ id: row.key, name: row.label })),
		plans.map((p) => p.prototype)
	);
	const attached = new Map(
		merged.map((row) => [row.id, plans.find((p) => p.prototype.project === row.imported?.project)])
	);
	return [
		...rows,
		...merged
			.filter((row) => !row.isBase)
			.map((row) => ({ key: row.id, label: row.name, tracker: undefined, project: undefined }))
	].map((row) => ({ ...row, initial: attached.get(row.key) }));
}

export function partCounts(parts: ProjectPart[]) {
	return categories
		.map((category) => {
			const total = parts.filter((row) => row.category === category).length;
			const singular = category === 'Factories' ? 'factory' : category.slice(0, -1).toLowerCase();
			return total + ' ' + (total === 1 ? singular : category.toLowerCase());
		})
		.join(', ');
}

export function projectPartWork(directory: HomeView['projectDirectory']) {
	const projects = directory?.filter((entry) => entry.name === 'harness');
	if (projects?.length !== 1 || !projects[0].partWork) return;
	return new Map(projects[0].partWork.map(({ id, running, queued }) => [id, { running, queued }]));
}

export function partsWithWork(
	parts: ProjectPart[],
	work: ReturnType<typeof projectPartWork>
): ProjectPart[] {
	if (!work) return parts;
	const total = (row: ProjectPart) => (row.work?.running ?? 0) + (row.work?.queued ?? 0);
	return parts
		.map((row) => ({ ...row, work: work.get(row.id) }))
		.sort((a, b) => total(b) - total(a));
}
export { mergeProjects, importSelection } from './prototypeReview';
