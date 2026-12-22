import { z } from 'zod';
import { executeClassifyParts } from '../../../../../../output/built-factories/PlatformsFactory/steps/classify-parts/classify-parts';
import type { ProjectPart } from './ProjectsFactory';
import type { AppViewerFetcher } from './appViewerAdapter.types';
import { enabled, type Kind } from './platformsView';

export { counts, enabled, iconFor, kinds, platformRelease } from './platformsView';
export type { Kind } from './platformsView';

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
export type Scope = 'all' | 'shared' | 'only';
export type Placement = { part: ProjectPart; kind: Kind; on: string[] };
const tools = new Set([
	'DesignFactory',
	'BuildFactory',
	'PlanFactory',
	'TestFactory',
	'FactoryPlanFactory',
	'FactoryBuildFactory',
	'UIPlanFactory',
	'UIBuildFactory',
	'UIDesignFactory',
	'PrototypeFactory',
	'FactoryReferenceCheckFactory'
]);
const distributed = new Set(['AgentsServerFactory', 'AppsServerFactory']);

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
