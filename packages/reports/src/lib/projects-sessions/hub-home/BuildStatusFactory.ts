import {
	projectBuiltResponseSchema,
	type BuildStatusInputPart,
	type PartBuildDisplay,
	type PartBuildState,
	type PartBuiltEntry,
	type ProjectBuiltResponse,
	type ProjectBuildSummary
} from './BuildStatusFactory.types';

export type {
	BuildStatusInputPart,
	PartBuildDisplay,
	PartBuildState,
	PartBuiltEntry,
	ProjectBuiltResponse,
	ProjectBuildSummary
} from './BuildStatusFactory.types';

const SAFE_PROJECT_RE = /^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,63}$/;
const MATCH_THRESHOLD = 90;

const isBuiltState = (s: PartBuildState) => s === 'built-matching' || s === 'built-differs';

/** Fetch validated built-yet status for a project from the Hub explore API. */
export async function fetchProjectBuiltStatus(
	project: string,
	send: typeof fetch = fetch
): Promise<ProjectBuiltResponse> {
	if (!SAFE_PROJECT_RE.test(project)) throw new Error('Invalid project identifier');
	const res = await send(`/api/explore/built/${encodeURIComponent(project)}`, {
		method: 'GET',
		credentials: 'same-origin',
		redirect: 'error'
	});
	if (!res.ok) throw new Error(`Built status unavailable (${res.status})`);
	return projectBuiltResponseSchema.parse(await res.json());
}

const STATUS_LABEL_TONE: Record<PartBuildState, { label: string; tone: PartBuildDisplay['tone'] }> =
	{
		'not-built': { label: 'Not built', tone: 'muted' },
		building: { label: 'Building', tone: 'info' },
		'built-differs': { label: 'Built, differs', tone: 'warn' },
		'built-matching': { label: 'Built', tone: 'ok' }
	};

/** @pure Describe one part's build state, comparison note and connection status. */
export function describePartBuildStatus(entry: PartBuiltEntry): PartBuildDisplay {
	if (entry.status === 'not-built') {
		return {
			...STATUS_LABEL_TONE['not-built'],
			comparisonText: 'Not compared',
			offerCompare: false,
			connectionNote: null
		};
	}
	const compared = entry.comparisonStatus === 'compared' && entry.matchPercent !== null;
	const comparisonText = compared
		? `${entry.matchPercent}% match`
		: (entry.comparisonNote ?? 'Not compared');
	const connectionNote =
		isBuiltState(entry.status) && !entry.connected
			? (entry.connectionNote ?? 'Built, not connected')
			: null;
	return {
		...STATUS_LABEL_TONE[entry.status],
		comparisonText,
		offerCompare: !compared,
		connectionNote
	};
}

/** @pure Summarize overall project build progress and prototype match percentage. */
export function summarizeProjectBuild(status: ProjectBuiltResponse): ProjectBuildSummary {
	const compared = status.comparisonStatus === 'compared' && status.matchPercent !== null;
	return {
		label: `${status.project}: ${status.percentBuilt}% built`,
		percentBuilt: status.percentBuilt,
		builtParts: status.builtParts,
		totalParts: status.totalParts,
		connectedParts: status.connectedParts,
		notConnectedParts: status.notConnectedParts,
		matchPercent: status.matchPercent,
		comparisonText: compared ? `Looks ${status.matchPercent}% like the prototype` : 'Not compared',
		offerCompare: !compared
	};
}

function resolveEntryState(
	part: BuildStatusInputPart,
	matchPercent: number | null
): PartBuildState {
	if (part.building) return 'building';
	if (!part.built) return 'not-built';
	if (matchPercent !== null && matchPercent < MATCH_THRESHOLD) return 'built-differs';
	return 'built-matching';
}

function toEntry(part: BuildStatusInputPart): PartBuiltEntry {
	const hasMatch = typeof part.matchPercent === 'number' && Number.isFinite(part.matchPercent);
	const matchPercent = hasMatch
		? Math.max(0, Math.min(100, Math.round(part.matchPercent as number)))
		: null;
	const status = resolveEntryState(part, matchPercent);
	const built = isBuiltState(status);
	const connected = part.kind === 'page' ? built || part.usedBy.length > 0 : part.usedBy.length > 0;
	return {
		id: part.id,
		kind: part.kind,
		group: part.group,
		status,
		connected,
		connectionNote: built && !connected ? 'Built, not connected' : null,
		build: null,
		matchPercent,
		comparisonStatus: hasMatch ? 'compared' : 'not-compared',
		comparisonNote: hasMatch ? null : 'Not compared',
		percentBuilt: null,
		builtParts: null,
		totalParts: null,
		stillToBuild: []
	};
}

function rollupPage(
	entry: PartBuiltEntry,
	entries: PartBuiltEntry[],
	usedBy: ReadonlyMap<string, readonly string[]>
): PartBuiltEntry {
	if (entry.kind !== 'page') return entry;
	const kids = entries.filter(
		(o) => o.kind !== 'page' && (usedBy.get(o.id) ?? []).includes(entry.id)
	);
	if (!kids.length) {
		const done = isBuiltState(entry.status) ? 1 : 0;
		return {
			...entry,
			builtParts: done,
			totalParts: 1,
			percentBuilt: done * 100,
			stillToBuild: done ? [] : [{ id: entry.id, kind: 'page' as const, status: entry.status }]
		};
	}
	const done = kids.filter((c) => isBuiltState(c.status)).length;
	return {
		...entry,
		builtParts: done,
		totalParts: kids.length,
		percentBuilt: Math.round((done / kids.length) * 100),
		stillToBuild: kids
			.filter((c) => !isBuiltState(c.status))
			.map((c) => ({ id: c.id, kind: c.kind, status: c.status }))
	};
}

/** @pure Compute truthful build status entries from parts and optional match percentages. */
export function computeBuildStatus(
	project: string,
	parts: readonly BuildStatusInputPart[],
	meta: { commit?: string | null; branch?: string | null } = {}
): ProjectBuiltResponse {
	const usedBy = new Map(parts.map((part) => [part.id, part.usedBy]));
	const initial = parts.map(toEntry);
	const rolled = initial.map((entry) => rollupPage(entry, initial, usedBy));
	const built = rolled.filter((entry) => isBuiltState(entry.status));
	const connectedParts = built.filter((entry) => entry.connected).length;
	const compared = rolled.filter((entry) => entry.matchPercent !== null);
	const matchPercent = compared.length
		? Math.round(compared.reduce((sum, e) => sum + (e.matchPercent ?? 0), 0) / compared.length)
		: null;
	return {
		project,
		commit: meta.commit ?? null,
		branch: meta.branch ?? null,
		totalParts: rolled.length,
		builtParts: built.length,
		connectedParts,
		notConnectedParts: built.length - connectedParts,
		percentBuilt: rolled.length ? Math.round((built.length / rolled.length) * 100) : 0,
		matchPercent,
		comparisonStatus: compared.length ? 'compared' : 'not-compared',
		comparisonNote: compared.length ? null : 'Not compared',
		parts: rolled
	};
}
