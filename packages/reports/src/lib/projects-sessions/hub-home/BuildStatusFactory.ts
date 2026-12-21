import {
	projectBuiltResponseSchema,
	type BuildBadgeData,
	type BuildLocation,
	type BuildMissingPart,
	type BuildProgressData,
	type BuildStatusInputPart,
	type BuildStatusKind,
	type PartBuiltWireEntry,
	type ProjectBuiltWireResponse,
	type ProjectBuildView
} from './BuildStatusFactory.types';

export type * from './BuildStatusFactory.types';

const SAFE_PROJECT_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/;
const MATCH_THRESHOLD = 90;

const isBuiltKind = (status: BuildStatusKind) =>
	status === 'built-match' || status === 'built-differs' || status === 'not-compared';

function mapStatusKind(entry: PartBuiltWireEntry): BuildStatusKind {
	if (entry.status === 'not-built') return 'not-built';
	if (entry.status === 'building') return 'building';
	if (entry.comparisonStatus === 'not-compared') return 'not-compared';
	return entry.status === 'built-differs' ? 'built-differs' : 'built-match';
}

function mapLocation(entry: PartBuiltWireEntry): BuildLocation {
	if (entry.status === 'not-built') return { kind: 'none' };
	const b = entry.build;
	if (!b) return { kind: 'unrecorded' };
	if (b.branch && (entry.status === 'building' || !b.version)) {
		return { kind: 'branch', branch: b.branch, prNumber: b.pr, sha: b.commit };
	}
	return b.version
		? { kind: 'build', version: b.version, sha: b.commit, builtAt: b.recordedAt }
		: { kind: 'unrecorded' };
}

function mapMissingParts(entry: PartBuiltWireEntry): BuildMissingPart[] {
	return entry.stillToBuild.map((child) => ({
		id: child.id,
		label: child.id,
		kindLabel: child.kind,
		status: child.status === 'building' ? 'building' : 'not-built'
	}));
}

/** @pure Map server built-status entry directly into BuildBadgeData for BuildBadge. */
export function toBuildBadgeData(entry: PartBuiltWireEntry): BuildBadgeData {
	const status = mapStatusKind(entry);
	const compared = entry.comparisonStatus === 'compared' && entry.matchPercent !== null;
	return {
		partId: entry.id,
		partLabel: entry.id,
		status,
		connected: entry.connected,
		location: mapLocation(entry),
		visual: entry.kind !== 'factory',
		matchPercent: entry.matchPercent,
		comparedLabel: compared ? null : 'Not compared',
		...(entry.designMatch ? { designMatch: entry.designMatch } : {}),
		builtPercent: entry.percentBuilt,
		builtCount: entry.builtParts,
		totalCount: entry.totalParts,
		missingParts: mapMissingParts(entry),
		canCompare: entry.status !== 'not-built' && !compared
	};
}

/** @pure Map server project built response directly into BuildProgressData for BuildProgress. */
export function toBuildProgressData(raw: ProjectBuiltWireResponse): BuildProgressData {
	const name = raw.project.trim();
	const title = name.toLowerCase() === 'harness' ? 'Harness Hub' : name;
	const summary =
		raw.notConnectedParts === 0 && raw.builtParts === raw.connectedParts
			? `${raw.builtParts} of ${raw.totalParts} pages, components and factories are built and connected in the real app.`
			: `${raw.builtParts} of ${raw.totalParts} parts built (${raw.connectedParts} connected, ${raw.notConnectedParts} not connected).`;
	return {
		title,
		percent: raw.percentBuilt,
		builtCount: raw.builtParts,
		totalCount: raw.totalParts,
		matchPercent: raw.matchPercent,
		summary
	};
}

/** @pure Map server project built wire response into component-ready ProjectBuildView. */
export function toProjectBuildView(raw: ProjectBuiltWireResponse): ProjectBuildView {
	return {
		project: raw.project,
		commit: raw.commit,
		branch: raw.branch,
		progress: toBuildProgressData(raw),
		parts: raw.parts.map(toBuildBadgeData),
		connectedParts: raw.connectedParts,
		notConnectedParts: raw.notConnectedParts,
		...(raw.branches ? { branches: raw.branches } : {})
	};
}

/** Fetch validated built-yet status mapped directly to BuildProgressData and BuildBadgeData[]. */
export async function fetchProjectBuiltStatus(
	project: string,
	send: typeof fetch = fetch
): Promise<ProjectBuildView> {
	if (!SAFE_PROJECT_RE.test(project)) throw new Error('Invalid project identifier');
	const res = await send(`/api/explore/built/${encodeURIComponent(project)}`, {
		method: 'GET',
		credentials: 'same-origin',
		redirect: 'error'
	});
	if (!res.ok) throw new Error(`Built status unavailable (${res.status})`);
	return toProjectBuildView(projectBuiltResponseSchema.parse(await res.json()));
}

function resolveInputStatus(
	part: BuildStatusInputPart,
	matchPercent: number | null
): BuildStatusKind {
	if (part.building) return 'building';
	if (!part.built) return 'not-built';
	if (matchPercent === null) return 'not-compared';
	return matchPercent < MATCH_THRESHOLD ? 'built-differs' : 'built-match';
}

function toInputBadge(part: BuildStatusInputPart): BuildBadgeData {
	const hasMatch = typeof part.matchPercent === 'number' && Number.isFinite(part.matchPercent);
	const matchPercent = hasMatch
		? Math.max(0, Math.min(100, Math.round(part.matchPercent as number)))
		: null;
	const status = resolveInputStatus(part, matchPercent);
	const built = isBuiltKind(status);
	const connected = part.kind === 'page' ? built || part.usedBy.length > 0 : part.usedBy.length > 0;
	return {
		partId: part.id,
		partLabel: part.id,
		status,
		connected,
		location: part.built ? { kind: 'unrecorded' } : { kind: 'none' },
		visual: part.kind !== 'factory',
		matchPercent,
		comparedLabel: hasMatch ? null : 'Not compared',
		canCompare: part.built && !hasMatch,
		missingParts: []
	};
}

function rollupInputPage(
	badge: BuildBadgeData,
	kindById: ReadonlyMap<string, BuildStatusInputPart['kind']>,
	usedBy: ReadonlyMap<string, readonly string[]>,
	all: readonly BuildBadgeData[]
): BuildBadgeData {
	if (kindById.get(badge.partId) !== 'page') return badge;
	const kids = all.filter(
		(other) =>
			kindById.get(other.partId) !== 'page' &&
			(usedBy.get(other.partId) ?? []).includes(badge.partId)
	);
	if (!kids.length) {
		const done = isBuiltKind(badge.status) ? 1 : 0;
		return {
			...badge,
			builtCount: done,
			totalCount: 1,
			builtPercent: done * 100,
			missingParts: done ? [] : [{ id: badge.partId, label: badge.partId, status: 'not-built' }]
		};
	}
	const done = kids.filter((child) => isBuiltKind(child.status)).length;
	const missingParts: BuildMissingPart[] = kids
		.filter((child) => !isBuiltKind(child.status))
		.map((child) => ({
			id: child.partId,
			label: child.partId,
			kindLabel: kindById.get(child.partId) ?? null,
			status: child.status === 'building' ? 'building' : 'not-built'
		}));
	return {
		...badge,
		builtCount: done,
		totalCount: kids.length,
		builtPercent: Math.round((done / kids.length) * 100),
		missingParts
	};
}

/** @pure Compute truthful ProjectBuildView using BuildBadgeData and BuildProgressData shapes. */
export function computeBuildStatus(
	project: string,
	parts: readonly BuildStatusInputPart[],
	meta: { commit?: string | null; branch?: string | null } = {}
): ProjectBuildView {
	const kindById = new Map(parts.map((part) => [part.id, part.kind]));
	const usedBy = new Map(parts.map((part) => [part.id, part.usedBy]));
	const initial = parts.map(toInputBadge);
	const rolled = initial.map((badge) => rollupInputPage(badge, kindById, usedBy, initial));
	const built = rolled.filter((badge) => isBuiltKind(badge.status));
	const connectedParts = built.filter((badge) => badge.connected).length;
	const notConnectedParts = built.length - connectedParts;
	const compared = rolled.filter((badge) => badge.matchPercent != null);
	const matchPercent = compared.length
		? Math.round(compared.reduce((sum, b) => sum + (b.matchPercent ?? 0), 0) / compared.length)
		: null;
	const percent = rolled.length ? Math.round((built.length / rolled.length) * 100) : 0;
	return {
		project,
		commit: meta.commit ?? null,
		branch: meta.branch ?? null,
		progress: {
			title: `${project}: ${percent}% built`,
			percent,
			builtCount: built.length,
			totalCount: rolled.length,
			matchPercent,
			summary: `${built.length} of ${rolled.length} parts built (${connectedParts} connected, ${notConnectedParts} not connected).`
		},
		parts: rolled,
		connectedParts,
		notConnectedParts
	};
}
