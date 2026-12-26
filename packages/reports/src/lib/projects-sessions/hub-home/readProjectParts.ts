import type {
	HomeProjectPartsQuery,
	HomeProjectPartsRead,
	HomeProjectPartsSource,
	HomeReadResult
} from './homeReads.types';

const maxProjects = 50;
const maxPartsPerProject = 500;

function newestChange(entries: HomeProjectPartsSource[], fallback: string): string {
	let best = '';
	let bestMs = Number.NEGATIVE_INFINITY;
	for (const entry of entries) {
		if (!entry.changedAt) continue;
		const parsed = Date.parse(entry.changedAt);
		if (Number.isFinite(parsed) && parsed > bestMs) {
			bestMs = parsed;
			best = new Date(parsed).toISOString();
		}
	}
	return best || fallback;
}

/** The project-parts operation: live parts from opened local projects, without filesystem paths. */
export async function readProjectParts(
	data: {
		sources: () => Promise<HomeProjectPartsSource[] | null>;
		now: () => number;
	},
	query?: HomeProjectPartsQuery
): Promise<HomeReadResult<HomeProjectPartsRead>> {
	const raw = await data.sources();
	if (!raw) return { status: 'unavailable' };
	const filtered = query?.projectId ? raw.filter((entry) => entry.id === query.projectId) : raw;
	const sorted = [...filtered].sort((a, b) => a.name.localeCompare(b.name));
	const readAt = new Date(data.now()).toISOString();
	const changedAt = newestChange(sorted, readAt);
	const projects = sorted.slice(0, maxProjects).map(({ id, name, branch, commit, parts }) => ({
		id,
		name,
		branch,
		commit,
		parts: parts.slice(0, maxPartsPerProject).map((part) => ({
			id: part.id,
			title: part.title,
			category: part.category,
			status: part.status,
			summary: part.summary,
			...(part.version ? { version: part.version } : {})
		}))
	}));
	return { status: 'ready', readAt, changedAt, projects, total: sorted.length };
}
