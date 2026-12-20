import type { DirectoryAgent } from '../../../components/projects-sessions/hub-home/hubPersonalAgentsProjection';
import type {
	AgentCardSource,
	AgentCardsSummary,
	ProjectAgentCardsOptions,
	ProjectedAgentCard,
	ProjectedAgentSource
} from './AgentsFactory.types';

/** Default freshness window before live agent status is marked stale. */
export const DEFAULT_AGENT_STALE_MS = 5 * 60_000;

/** @pure Returns true when a live agent timestamp is older than maxAgeMs relative to now. */
export function isAgentStatusStale(
	lastSeenIso: string | null | undefined,
	now: number,
	maxAgeMs = DEFAULT_AGENT_STALE_MS
): boolean {
	if (!lastSeenIso || !Number.isFinite(now)) return false;
	const parsed = Date.parse(lastSeenIso);
	return Number.isFinite(parsed) && now - parsed > maxAgeMs;
}

/** @pure Projects direct and folded directory agent rows for AgentsPage and HomePage. */
export function projectAgentCards(
	agents: readonly DirectoryAgent[],
	live: readonly AgentCardSource[] | null,
	options: ProjectAgentCardsOptions = {}
): ProjectedAgentCard[] {
	const directory =
		agents.find((agent) => agent.area === 'work' && agent.directory)?.directory ?? [];
	const rows = new Map(directory.map((row) => [row.agent.id, row]));
	const maxAgeMs = options.maxAgeMs ?? DEFAULT_AGENT_STALE_MS;
	const toStale = (source?: ProjectedAgentSource, fallbackSince?: string) => {
		const lastSeenAt = fallbackSince ?? source?.since ?? null;
		return {
			lastSeenAt,
			stale: options.now !== undefined && isAgentStatusStale(lastSeenAt, options.now, maxAgeMs)
		};
	};
	const direct = agents.map((agent) => {
		const row = rows.get(agent.id);
		rows.delete(agent.id);
		const listed = live?.find((entry) => entry.id === agent.id && agent.area === 'work');
		const source = listed ? (row?.source ?? listed) : undefined;
		return {
			agent: row && listed ? { ...row.agent, name: agent.name } : agent,
			source,
			actionable: !row || Boolean(listed),
			...toStale(source, listed?.since)
		};
	});
	for (const { id } of live ?? []) rows.delete(id);
	const folded = [...rows.values()].map((row) => ({
		...row,
		actionable: false,
		...toStale(row.source)
	}));
	return [...direct, ...folded];
}

/** @pure Computes status counts and header text while keeping unavailable distinct from empty. */
export function summarizeAgentCards(
	cards: readonly Pick<ProjectedAgentCard, 'agent' | 'source'>[],
	live: readonly AgentCardSource[] | null
): AgentCardsSummary {
	if (!cards.length && live === null) {
		return { total: 0, running: 0, ready: 0, offline: 0, needs: 0, label: '' };
	}
	let running = 0;
	let ready = 0;
	let offline = 0;
	let needs = 0;
	for (const { agent, source } of cards) {
		if (source?.state === 'offline') offline++;
		else if (agent.status.tone === 'working') running++;
		else if (agent.status.tone === 'needs') needs++;
		else ready++;
	}
	let needsText = '';
	if (needs === 1) needsText = '1 needs you';
	else if (needs > 1) needsText = `${needs} need you`;
	const label = [`${running} running`, `${ready} ready`, `${offline} offline`, needsText]
		.filter(Boolean)
		.join(' · ');
	return { total: cards.length, running, ready, offline, needs, label };
}
