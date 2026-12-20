import { shortCommit } from '../../../helpers/strings/shortCommit';
import { z } from 'zod';
import { executeClassifyParts } from '../../../../../../output/built-factories/PlatformsFactory/steps/classify-parts/classify-parts';
import type { ProjectPart } from './ProjectsFactory';
import type { AppViewerFetcher } from './appViewerAdapter.types';

const id = z.string().regex(/^[A-Za-z0-9_-][A-Za-z0-9_.-]{0,127}$/);
const adapter = z.object({ id, name: z.string(), description: z.string(), path: z.string() });
const platform = adapter.extend({
	status: z.string(),
	technology: z.string(),
	version: z.string().nullable(),
	build: z.string().nullable(),
	recordedAt: z.string().nullable(),
	adapters: z.array(adapter)
});
const response = z.object({
	projectId: id,
	revision: z.string().min(1),
	platforms: z.array(platform)
});
export type Platform = z.infer<typeof platform>;
export const kinds = [
	'Pages',
	'Components',
	'App factories',
	'Server factories',
	'Build tools',
	'Adapters'
] as const;
export type Kind = (typeof kinds)[number];
export type Scope = 'all' | 'shared' | 'only';
export type Placement = { part: ProjectPart; kind: Kind; on: string[] };
const tools = new Set(['DesignFactory', 'BuildFactory', 'PlanFactory', 'TestFactory']);
const distributed = new Set(['AgentsServerFactory', 'AppsServerFactory']);
export const enabled = (p: Platform) => p.status.toLowerCase() !== 'not set up';

export async function readPlatforms(project: string, send: AppViewerFetcher = fetch) {
	const key = id.parse(project);
	const res = await send('/api/projects/' + encodeURIComponent(key) + '/platforms', {
		method: 'GET',
		credentials: 'same-origin',
		redirect: 'error'
	});
	if (!res.ok) throw Error('Platforms unavailable');
	const payload = response.parse(await res.json());
	if (
		payload.projectId !== project ||
		new Set(payload.platforms.map((p) => p.id)).size !== payload.platforms.length
	)
		throw Error('Project mismatch');
	return payload;
}
function kindFor(part: ProjectPart): Kind {
	if (part.category !== 'Factories') return part.category;
	if (tools.has(part.id)) return 'Build tools';
	return part.id.endsWith('ServerFactory') ? 'Server factories' : 'App factories';
}
function placedOn(part: ProjectPart, kind: Kind, p: Platform) {
	if (kind === 'Build tools') return p.id === 'cli';
	if (kind === 'Server factories')
		return ['worker', 'server'].includes(p.id) || (p.id === 'cli' && distributed.has(part.id));
	return ['ios', 'macos', 'web', 'android'].includes(p.id);
}
function adaptersFor(p: Platform): Placement[] {
	return p.adapters.map((a) => ({
		kind: 'Adapters',
		on: [p.id],
		part: {
			id: a.id,
			title: a.name,
			summary: a.description,
			category: 'Components',
			status: 'Source',
			usedBy: [p.name]
		}
	}));
}
export async function projectPlatforms(
	platforms: Platform[],
	parts: ProjectPart[]
): Promise<Placement[]> {
	const active = platforms.filter(enabled);
	if (!active.length) return [];
	const rows: Placement[] = parts
		.map((part) => {
			const kind = kindFor(part);
			return { part, kind, on: active.filter((p) => placedOn(part, kind, p)).map((p) => p.id) };
		})
		.filter((r) => r.on.length);
	rows.push(...active.flatMap(adaptersFor));
	if (!rows.length) return [];
	const result = await executeClassifyParts({
		platforms: active.map((p) => ({ id: p.id, version: p.version || 'Not recorded' })),
		parts: rows.map(({ part, kind, on }) => ({
			id: part.id,
			kind,
			placement: on,
			version: part.version || 'Not recorded'
		}))
	});
	const mapped = z
		.array(z.object({ id: z.string(), runsOn: z.array(z.string()) }))
		.parse(result.classifiedParts);
	return rows.map((row, i) => {
		const actual = mapped[i];
		if (!actual || actual.id !== row.part.id) throw Error('Platform part mismatch');
		return { ...row, on: actual.runsOn };
	});
}
export function partsFor(
	rows: Placement[],
	platform: string,
	kind: Kind,
	{ scope, query, work }: { scope: Scope; query: string; work: boolean }
) {
	const needle = query.trim().toLowerCase();
	return rows.filter(
		({ on, kind: k, part }) =>
			k === kind &&
			on.includes(platform) &&
			(scope === 'all' || (scope === 'only') === (on.length === 1)) &&
			(!work || Boolean(part.work)) &&
			(part.title + ' ' + part.id).toLowerCase().includes(needle)
	);
}

export const iconFor = (id: string) => {
	if (id === 'macos') return 'M5 5h14v10H5zM2.5 18.5h19';
	if (id === 'cli') return 'M3 4.5h18v15H3zM7 9.5l3 2.5-3 2.5M12.5 15H17';
	if (id === 'web')
		return 'M3.5 12a8.5 8.5 0 1 1 17 0a8.5 8.5 0 1 1-17 0h17M12 3.5c2.6 2.6 3.6 5.4 3.6 8.5s-1 5.9-3.6 8.5C9.4 17.9 8.4 15.1 8.4 12s1-5.9 3.6-8.5z';
	if (['ios', 'android'].includes(id))
		return 'M9 3h6q2 0 2 2v14q0 2-2 2H9q-2 0-2-2V5q0-2 2-2M11 18h2';
	return 'M7 18.5a4.2 4.2 0 0 1-.5-8.4 5.8 5.8 0 0 1 11.2 1.2 3.7 3.7 0 0 1-.5 7.2z';
};
export function counts(rows: Placement[], id: string) {
	return kinds
		.map((kind) => ({ kind, n: rows.filter((r) => r.kind === kind && r.on.includes(id)).length }))
		.filter((c) => c.n);
}

const releaseDate = new Intl.DateTimeFormat('en-GB', {
	day: 'numeric',
	month: 'short',
	timeZone: 'UTC'
});

/** Shorten only a Hub-generated release stamp whose commit matches this build. */
export function platformRelease(p: Platform) {
	const commit = p.build && /^[0-9a-f]{40}$/i.test(p.build) ? p.build : null;
	const stamp = p.version?.match(/^([0-9]+[.][0-9]+[.][0-9]+)-([0-9a-f]{40})[.][0-9]+$/i);
	const version = stamp && stamp[2] === commit ? stamp[1] : p.version;
	const build = commit ? 'Commit ' + shortCommit(commit) : p.build;
	const date = p.recordedAt && new Date(p.recordedAt);
	const when = date && Number.isFinite(date.getTime()) ? releaseDate.format(date) : p.recordedAt;
	return { version, details: [build, when].filter(Boolean).join(' · ') };
}
