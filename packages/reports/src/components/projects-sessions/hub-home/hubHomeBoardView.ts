// @harness-uid u_ycw5bvew23
import { homeBoardColumn } from '$reports/lib/projects-sessions/hub-home/homeBoardCards';
import type {
	HomeBoard,
	HomeBoardCard
} from '$reports/lib/projects-sessions/hub-home/homeBoard.types';
import type {
	HomeOpenAsk,
	HomeSubscription
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import { count, staleReading } from './hubHomePresentation';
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

/** An older Mac sends only rows in motion: one card per item, from its most pressing row. */
function cardsFromRows(live: HomeLiveOverview): HomeBoardCard[] {
	const seen = new Set<string>();
	return live.projects.flatMap((project) =>
		project.rows.flatMap((row) => {
			// A finished run of unfinished work says nothing about where the item is now.
			if (seen.has(row.itemId) || (row.state === 'finished' && row.status !== 'done')) return [];
			seen.add(row.itemId);
			return [{ column: homeBoardColumn(row), project: project.agent, row }];
		})
	);
}

/** Items the Mac counted but did not send, per drawn column. Every open question is listed. */
function unsentTotal(
	board: HomeBoard,
	asks: HomeOpenAsk[],
	project: string,
	column: View.BoardColumnId
): number {
	if (column === 'needs') return 0;
	const sentAs = column === 'waiting' ? 'blocked' : column;
	const unsent = board.counts
		.filter((count) => !project || count.project === project)
		.reduce((sum, count) => {
			const sent = board.cards.filter((c) => c.project === count.project && c.column === sentAs);
			return sum + Math.max(0, count[sentAs] - sent.length);
		}, 0);
	if (column !== 'waiting') return unsent;
	/** A question past the card limit was counted as blocked, and is listed under Needs you. */
	const listed = new Set(board.cards.map((card) => card.row.itemId));
	const moved = asks.filter(
		(ask) => !listed.has(ask.itemId) && (!project || ask.agentName === project)
	);
	return Math.max(0, unsent - moved.length);
}

/** Open tasks an older Mac counted but sent no row for. */
function unlisted(older: HomeLiveOverview | undefined, project: string, listed: number) {
	const open = (older?.projects ?? [])
		.filter((entry) => !project || entry.agent === project)
		.reduce((sum, entry) => sum + entry.counts.open, 0);
	return Math.max(0, open - listed);
}

/** @pure The columns for one project filter and search, with honest counts. */
export function boardView(
	live: HomeLiveOverview | undefined,
	asks: HomeOpenAsk[],
	filter: View.BoardFilter
): View.BoardView {
	const { project, search } = filter;
	const full = live?.board;
	const cards = askedCards(full?.cards ?? (live ? cardsFromRows(live) : []), asks);
	const query = search.trim().toLowerCase();
	const matches = (card: View.BoardViewCard) =>
		(!project || card.project === project) &&
		(!query ||
			`${card.row.title} ${card.project} ${card.row.itemId}`.toLowerCase().includes(query));
	const columns = boardColumns.map(({ id, label }) => {
		const shown = cards.filter((card) => card.column === id && matches(card));
		const unsent = query || !full ? 0 : unsentTotal(full, asks, project, id);
		return { id, label, cards: shown, total: shown.length + unsent };
	});
	const totals = new Map<string, number>();
	for (const card of cards)
		if (card.column !== 'done') totals.set(card.project, (totals.get(card.project) ?? 0) + 1);
	const todo = cards.filter((card) => card.column === 'todo' && matches(card)).length;
	/** A live overview without a board comes from an older Mac. */
	const older = live && !full ? live : undefined;
	return {
		columns,
		projects: [...totals]
			.map(([name, total]) => ({ name, total }))
			.sort((a, b) => b.total - a.total || a.name.localeCompare(b.name)),
		open: [...totals.values()].reduce((sum, total) => sum + total, 0),
		partial: Boolean(older),
		unlistedOpen: unlisted(older, project, todo)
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

function computerWorkers({ modelProcessCount, testRunnerCount }: HomeComputer) {
	return [
		modelProcessCount && count(modelProcessCount, 'model process', 'model processes'),
		testRunnerCount && count(testRunnerCount, 'test runner')
	]
		.filter(Boolean)
		.join(' · ');
}

function computerActivity({
	agentCount,
	remoteRuns,
	modelProcessCount,
	testRunnerCount
}: HomeComputer) {
	const runs = agentCount ?? remoteRuns;
	if (runs) return count(runs, 'run');
	const workers = (modelProcessCount ?? 0) + (testRunnerCount ?? 0);
	if (workers) return count(workers, 'worker');
	return runs === 0 ? '0 runs' : undefined;
}

/** @pure A computer's reported health, resources and active work. */
export function boardComputer(machine: HomeComputer) {
	const { name, status } = machine;
	const offline = status === 'offline';
	const resources = offline ? {} : (machine.resources ?? {});
	return {
		name,
		status,
		word: computerStates[status],
		cpu: cpuReading(resources),
		ram: ramReading(resources),
		pressure: resources.memoryPressure && pressureLabel[resources.memoryPressure],
		activity: offline ? undefined : computerActivity(machine),
		workers: offline ? '' : computerWorkers(machine)
	};
}

/**
 * @pure Each provider's weekly limit leads and its 5-hour one follows. Without a current reading
 * there is no limit to show.
 */
export function boardQuota(quota: HomeSubscription[], now: number) {
	return (['claude', 'codex'] as const).map((provider) => {
		const own = quota.find((entry) => entry.provider === provider);
		const limits = own && !staleReading(own.readAt, now) ? own.limits : [];
		return { provider, ...quotaWindows(provider, limits) };
	});
}
