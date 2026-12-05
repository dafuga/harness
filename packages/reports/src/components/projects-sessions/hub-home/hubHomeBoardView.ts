// @harness-uid u_ycw5bvew23
import { homeBoardColumn } from '$reports/lib/projects-sessions/hub-home/homeBoardCards';
import type { HubArea, HubScope } from '../../../lib/projects-sessions/hub-home/hubScope.types';

const matchesScope = (area: HubArea, scope: HubScope) => scope === 'both' || area === scope;
import type {
	HomeBoard,
	HomeBoardCard
} from '$reports/lib/projects-sessions/hub-home/homeBoard.types';
import type {
	HomeOpenAsk,
	HomeSubscription
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { count, quotaProvidersFor, staleReading } from './hubHomePresentation';
import { quotaWindows } from './hubQuotaWindows';
import { askedCards } from './hubHomeBoardAsks';
import type {
	HomeComputer,
	HomeLiveOverview
} from '$reports/lib/projects-sessions/hub-home/homeLive.types';
import type * as View from './hubHomeBoardView.types';

export const boardColumns: { id: View.BoardColumnId; label: string }[] = [
	{ id: 'needs', label: 'Needs you' },
	{ id: 'todo', label: 'To do' },
	{ id: 'progress', label: 'In progress' },
	{ id: 'waiting', label: 'Waiting' },
	{ id: 'done', label: 'Done' }
];

function cardsFromRows(live: HomeLiveOverview): HomeBoardCard[] {
	const seen = new Set<string>();
	return live.projects.flatMap((p) =>
		p.rows.flatMap((row) => {
			if (seen.has(row.itemId) || (row.state === 'finished' && row.status !== 'done')) return [];
			seen.add(row.itemId);
			return [
				{ column: homeBoardColumn(row), project: p.agent, ...(p.area && { area: p.area }), row }
			];
		})
	);
}

function unsentTotal(
	board: HomeBoard,
	asks: HomeOpenAsk[],
	filter: { project: string; scope: HubScope },
	column: View.BoardColumnId
): number {
	if (column === 'needs') return 0;
	const { project, scope } = filter;
	const sentAs = column === 'waiting' ? 'blocked' : column;
	const unsent = board.counts
		.filter((e) => matchesScope(e.area ?? 'work', scope) && (!project || e.project === project))
		.reduce((sum, e) => {
			const sent = board.cards.filter(
				(c) =>
					c.project === e.project &&
					(c.area ?? 'work') === (e.area ?? 'work') &&
					c.column === sentAs
			);
			return sum + Math.max(0, e[sentAs] - sent.length);
		}, 0);
	if (column !== 'waiting') return unsent;
	const listed = new Set(board.cards.map((c) => c.row.itemId));
	const moved = asks.filter(
		(a) =>
			!listed.has(a.itemId) &&
			matchesScope(a.area ?? 'work', scope) &&
			(!project || a.agentName === project)
	);
	return Math.max(0, unsent - moved.length);
}
function unlisted(
	older: HomeLiveOverview | undefined,
	filter: { project: string; scope: HubScope },
	listed: number
) {
	const open = (older?.projects ?? [])
		.filter(
			(e) =>
				matchesScope(e.area ?? 'work', filter.scope) &&
				(!filter.project || e.agent === filter.project)
		)
		.reduce((sum, e) => sum + e.counts.open, 0);
	return Math.max(0, open - listed);
}

function matchesCard(card: View.BoardViewCard, project: string, query: string): boolean {
	if (project && card.project !== project) return false;
	if (!query) return true;
	return `${card.row.title} ${card.project} ${card.row.itemId}`.toLowerCase().includes(query);
}

function scopedBoardCards(
	live: HomeLiveOverview | undefined,
	asks: HomeOpenAsk[],
	scope: HubScope
) {
	const scopedAsks = asks.filter((a) => matchesScope(a.area ?? 'work', scope));
	const raw = live?.board?.cards ?? (live ? cardsFromRows(live) : []);
	return {
		scopedAsks,
		cards: askedCards(raw, scopedAsks).filter((c) => matchesScope(c.area ?? 'work', scope))
	};
}

/** @pure The columns for one scope, project filter and search, with honest counts. */
export function boardView(
	live: HomeLiveOverview | undefined,
	asks: HomeOpenAsk[],
	filter: View.BoardFilter
): View.BoardView {
	const { project, search, scope = 'both' } = filter;
	const full = live?.board;
	const { scopedAsks, cards } = scopedBoardCards(live, asks, scope);
	const query = search.trim().toLowerCase();
	const columns = boardColumns.map(({ id, label }) => {
		const shown = cards.filter((card) => card.column === id && matchesCard(card, project, query));
		const unsent = query || !full ? 0 : unsentTotal(full, scopedAsks, { project, scope }, id);
		return { id, label, cards: shown, total: shown.length + unsent };
	});
	const totals = new Map<string, number>();
	for (const card of cards)
		if (card.column !== 'done') totals.set(card.project, (totals.get(card.project) ?? 0) + 1);
	const todo = cards.filter(
		(card) => card.column === 'todo' && matchesCard(card, project, query)
	).length;
	const older = live && !full ? live : undefined;
	return {
		columns,
		projects: [...totals]
			.map(([name, total]) => ({ name, total }))
			.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
		open: [...totals.values()].reduce((sum, total) => sum + total, 0),
		partial: Boolean(older),
		unlistedOpen: unlisted(older, { project, scope }, todo)
	};
}

/** @pure Running sessions, split by the model family each run records. */
export function boardSessions(live: HomeLiveOverview | undefined) {
	const running = (live?.projects ?? [])
		.flatMap((project) => project.rows)
		.filter((row) => row.state === 'running');
	const claude = running.filter((row) => /^claude/i.test(row.model ?? '')).length;
	const codex = running.filter((row) => /^(gpt|codex)/i.test(row.model ?? '')).length;
	const hidden = live?.hiddenRuns ?? 0;
	const other = running.length - claude - codex;
	const parts = [
		claude && `${claude} Claude`,
		codex && `${codex} Codex`,
		other && `${other} other`,
		hidden && `${hidden} private`
	].filter(Boolean);
	return { total: running.length + hidden, detail: parts.join(' · ') || 'Nothing running' };
}

const computerStates = {
	ok: 'Healthy',
	busy: 'Busy',
	overloaded: 'Overloaded',
	offline: 'Offline'
} as const;
const resourceNumber = new Intl.NumberFormat('en', { maximumFractionDigits: 1 });
const pressureLabel = {
	normal: 'Normal pressure',
	warn: 'Elevated pressure',
	critical: 'Critical pressure'
} as const;

function cpuReading({ loadOne, cores }: NonNullable<HomeComputer['resources']>) {
	if (loadOne === undefined || !cores) return null;
	return {
		value: `${resourceNumber.format(loadOne)} load / ${count(cores, 'core')}`,
		filled: Math.min((100 * loadOne) / cores, 100)
	};
}

function ramReading({ ramAvailableMB, ramTotalMB }: NonNullable<HomeComputer['resources']>) {
	if (ramAvailableMB === undefined || !ramTotalMB) return null;
	const used = Math.max(0, ramTotalMB - ramAvailableMB);
	return {
		value: `${resourceNumber.format(used / 1024)} / ${resourceNumber.format(ramTotalMB / 1024)} GB used`,
		filled: (100 * used) / ramTotalMB
	};
}

/** @pure A computer's reported health, resources and running sessions. */
export function boardComputer(machine: HomeComputer) {
	const { name, status, agentCount, remoteRuns } = machine;
	const offline = status === 'offline';
	const resources = offline ? {} : (machine.resources ?? {});
	const sessions = offline ? 0 : (agentCount ?? remoteRuns);
	return {
		name,
		status,
		word: computerStates[status],
		cpu: cpuReading(resources),
		ram: ramReading(resources),
		pressure: resources.memoryPressure && pressureLabel[resources.memoryPressure],
		activity: sessions === undefined ? 'Sessions unavailable' : count(sessions, 'session')
	};
}

/**
 * @pure Each provider's weekly limit leads and its 5-hour one follows. Without a current reading
 * there is no limit to show.
 */
export function boardQuota(quota: HomeSubscription[], now: number) {
	return quotaProvidersFor(quota).map((provider) => {
		const own = quota.find((entry) => entry.provider === provider);
		const limits = own && !staleReading(own.readAt, now) ? own.limits : [];
		return { provider, ...quotaWindows(provider, limits) };
	});
}
