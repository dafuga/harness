import { formatProjectName } from './projectDisplayName';
import { measurements, partVersion } from './ProjectsFactory.types';
import type { initialProjectPlans } from './PlansFactory';
import { categories } from './projectsView';
import { mergeProjects } from './prototypeReview';
import type { Review } from './prototypeReview.types';
export { mergeProjects, importSelection } from './prototypeReview';
import type { HomeView } from '../../../components/projects-sessions/hub-home/hubHomeView.types';
import type {
	ExplorerUiPartSummary,
	LiveProjectPartsSnapshot
} from '../../../../../hub/src/lib/explorer/readLiveProjectParts.types';
import type { ProjectSnapshot } from '../../../../../desktop/src/models/development-tooling/Desktop.types';
import type { ExplorerResult, ProjectCatalogData, ProjectOverviewData, ProjectOverviewTask, ProjectPart, ProjectTab } from './ProjectsFactory.types';
export type { ExplorerResult, ProjectCatalogData, ProjectOverviewData, ProjectOverviewTask, ProjectPart, ProjectTab };
export { categories, projectTabs } from './projectsView';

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
			branch: snapshot.revision.branch,
			commit: snapshot.revision.commit,
			pageSpeed: measurements(row, partCategory(row.category)),
			version: partVersion(row),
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

function explorerPart(
	row:
		| LiveProjectPartsSnapshot['pages'][number]
		| LiveProjectPartsSnapshot['components'][number]
		| LiveProjectPartsSnapshot['factories'][number]
): ProjectPart {
	const category = partCategory('kind' in row ? row.kind : 'factory');
	const raw =
		'screenshots' in row
			? (row.screenshots?.desktop ?? row.screenshots?.phone ?? row.screenshots?.tablet)
			: undefined;
	const image = raw && /^\/api\/explore\/screenshot\/[a-z0-9-]+\.png$/.test(raw) ? raw : undefined;
	return {
		id: row.name,
		pageSpeed: measurements(row, category),
		title: row.name.replace(/([a-z])([A-Z])/g, '$1 $2'),
		category,
		status: row.status,
		summary: 'summary' in row ? row.summary : '',
		usedBy: row.usedBy,
		pageConsumers: row.pageConsumers,
		contract: row.contract,
		published: 'screenshots' in row ? publishedReview(row) : undefined,
		image
	};
}

export function explorerParts(snapshot: LiveProjectPartsSnapshot): ProjectPart[] {
	return [...snapshot.pages, ...snapshot.components, ...snapshot.factories].map(explorerPart);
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
			(!onlyWork || partWorkTotal(row) > 0) &&
			[row.id, row.title, row.summary].some((value) => value.toLowerCase().includes(term))
	);
}

function baseChoices(view: HomeView, catalog: boolean) {
	const linked: { id: string; name: string }[] =
		(view.native ? view.native.projects : view.projects) ?? [];
	const names = new Set(linked.map((row) => row.name.trim().toLowerCase()));

	const overview = view.overview?.status === 'ready' ? view.overview : view.trackerProjects;
	const cards = overview?.projects ?? [];
	const work = new Map(cards.map((card) => [card.agent, card.counts]));
	const directory =
		view.projectDirectory ??
		cards.map(({ agent, state }) => ({ name: agent, state, needsYou: undefined }));
	return [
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
		...directory
			.filter((row) => !catalog || row.name.trim().toLowerCase() !== 'harness')
			.map((row) => ({
				key: 'tracker:' + row.name,
				project: undefined,
				label: names.has(row.name.trim().toLowerCase())
					? formatProjectName(row.name) + ' · Tracker'
					: formatProjectName(row.name),
				tracker: { ...row, counts: work.get(row.name) }
			}))
	];
}
/** Joins the page's initial plans (from PlansFactory.initialProjectPlans) onto the project chips. */
export function projectChoices(
	view: HomeView,
	catalog: boolean,
	plans: ReturnType<typeof initialProjectPlans> = []
) {
	const rows = Array.from(
		new Map(baseChoices(view, catalog).map((row) => [row.key, row])).values()
	);
	const merged = mergeProjects(
		rows.map((row) => ({ id: row.key, name: row.label })),
		plans.map((p) => p.prototype)
	);
	const attached = new Map(
		merged.map((row) => [row.id, plans.find((p) => p.prototype.project === row.imported?.project)])
	);
	return [
		...rows.filter((row) => !row.tracker || attached.has(row.key)),
		...merged
			.filter((row) => !row.isBase)
			.map((row) => ({ key: row.id, label: row.name, tracker: undefined, project: undefined }))
	].map((row) => {
		const initial = attached.get(row.key);
		return { ...row, label: initial?.prototype.name ?? row.label, initial };
	});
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

function positiveCount(value: number): number {
	return Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

export function partWorkTotal(part: ProjectPart): number {
	return positiveCount(part.work?.running ?? 0) + positiveCount(part.work?.queued ?? 0);
}

export function projectPartWork(directory: HomeView['projectDirectory']) {
	const projects = directory?.filter((entry) => entry.name === 'harness');
	if (projects?.length !== 1 || !projects[0].partWork) return;
	const entries = new Map<string, { running: number; queued: number }>();
	for (const item of projects[0].partWork) {
		const running = positiveCount(item.running);
		const queued = positiveCount(item.queued);
		if (running > 0 || queued > 0) entries.set(item.id, { running, queued });
	}
	return entries;
}

export function partsWithWork(
	parts: ProjectPart[],
	work: ReturnType<typeof projectPartWork>
): ProjectPart[] {
	if (!work) return parts;
	return parts
		.map((row) => {
			const entry = work.get(row.id);
			if (!entry) return { ...row, work: undefined };
			const running = positiveCount(entry.running);
			const queued = positiveCount(entry.queued);
			return running > 0 || queued > 0
				? { ...row, work: { running, queued } }
				: { ...row, work: undefined };
		})
		.sort((a, b) => partWorkTotal(b) - partWorkTotal(a));
}
