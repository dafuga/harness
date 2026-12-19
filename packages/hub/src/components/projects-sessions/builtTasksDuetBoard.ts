import type {
	HomeBoardCard,
	HomeBoardColumn
} from '$reports/lib/projects-sessions/hub-home/homeBoard.types';
import type {
	HomeLiveOverview,
	HomeWorkRow
} from '$reports/lib/projects-sessions/hub-home/homeLive.types';
import type { HomeAgent, HomePlan } from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type {
	DuetTaskItem,
	DuetTaskMessage,
	DuetTaskState,
	DuetTaskStep
} from '../../built/components/tasks-duet/duetTasks.types';
import { formatTaskModelMeta } from '../../built/components/tasks-duet/taskModelMeta';
import type { DuetBoardCardInput, DuetReplyPair } from './builtTasksDuetView.types';

export function isHomeBoardCard(card: DuetBoardCardInput): card is HomeBoardCard {
	return 'row' in card && Boolean(card.row && typeof card.row.itemId === 'string');
}

export function shortTime(iso: string, now: number): string {
	const ms = Date.parse(iso);
	if (!Number.isFinite(ms)) return '';
	const mins = Math.max(0, Math.round(Math.abs(now - ms) / 60_000));
	if (mins < 60) return `${mins}m`;
	const hrs = Math.round(mins / 60);
	if (hrs < 24) return `${hrs}h`;
	return `${Math.round(hrs / 24)}d`;
}

export function isUserOwned(agent: string | null | undefined): boolean {
	if (!agent) return true;
	const lower = agent.trim().toLowerCase();
	return lower === 'daniel' || lower === 'you';
}

function rowToBoardColumn(row: HomeWorkRow): HomeBoardColumn {
	if (row.status === 'done') return 'done';
	if (row.state === 'running') return 'progress';
	if (row.state === 'blocked') return 'blocked';
	return 'todo';
}

function cardsFromProjects(liveOverview: HomeLiveOverview): HomeBoardCard[] {
	const seen = new Set<string>();
	const cards: HomeBoardCard[] = [];
	for (const project of liveOverview.projects) {
		for (const row of project.rows) {
			if (seen.has(row.itemId) || (row.state === 'finished' && row.status !== 'done')) continue;
			seen.add(row.itemId);
			cards.push({ column: rowToBoardColumn(row), project: project.agent, row });
		}
	}
	return cards;
}

export function extractBoardCards(
	liveOverview?: HomeLiveOverview | null,
	boardCards?: ReadonlyArray<DuetBoardCardInput> | null
): HomeBoardCard[] {
	if (liveOverview?.board?.cards?.length) return liveOverview.board.cards;
	const direct = (boardCards ?? []).filter(isHomeBoardCard);
	if (direct.length) return direct;
	return liveOverview?.projects?.length ? cardsFromProjects(liveOverview) : [];
}

export function buildStepsLookup(
	plans?: ReadonlyArray<HomePlan> | null
): Map<string, DuetTaskStep[]> {
	const map = new Map<string, DuetTaskStep[]>();
	for (const plan of plans ?? []) {
		if (!plan.steps?.length) continue;
		let markedCurrent = false;
		const steps: DuetTaskStep[] = plan.steps.map((step) => {
			if (step.done) return { id: step.id, label: step.title, status: 'done' };
			if (!markedCurrent) {
				markedCurrent = true;
				return { id: step.id, label: step.title, status: 'current' };
			}
			return { id: step.id, label: step.title, status: 'pending' };
		});
		map.set(plan.id, steps);
	}
	return map;
}

function addCardNotes(
	map: Map<string, DuetTaskMessage[]>,
	cards: ReadonlyArray<HomeBoardCard> | null | undefined,
	now: number
): void {
	for (const card of cards ?? []) {
		if (!card.notes?.length) continue;
		map.set(
			card.row.itemId,
			card.notes.map((note, idx) => ({
				id: `${card.row.itemId}-note-${idx + 1}`,
				sender: 'agent',
				author: card.row.owner || card.project,
				text: note.text,
				time: shortTime(note.at, now)
			}))
		);
	}
}

export function buildMessagesLookup(
	agents?: ReadonlyArray<HomeAgent> | null,
	cards?: ReadonlyArray<HomeBoardCard> | null,
	now = Date.now()
): Map<string, DuetTaskMessage[]> {
	const map = new Map<string, DuetTaskMessage[]>();
	addCardNotes(map, cards, now);
	for (const agent of agents ?? []) {
		if (!agent.itemId || !agent.messages?.length || map.has(agent.itemId)) continue;
		map.set(
			agent.itemId,
			agent.messages.map((msg) => ({
				id: msg.id,
				sender: msg.from === 'you' ? 'user' : 'agent',
				author: msg.from === 'you' ? 'You' : agent.name,
				text: msg.text,
				time: shortTime(msg.at, now)
			}))
		);
	}
	return map;
}

function boardCardState(card: HomeBoardCard): {
	section: DuetTaskItem['section'];
	state: DuetTaskState;
	label: string;
	canDone: boolean;
} {
	if (card.column === 'done' || card.row.status === 'done') {
		return { section: 'resolved', state: 'done', label: 'Done', canDone: false };
	}
	if (card.column === 'progress' || card.row.state === 'running') {
		return { section: 'important', state: 'working', label: 'Working', canDone: false };
	}
	if (card.column === 'blocked' || card.row.state === 'blocked') {
		return { section: 'important', state: 'waiting', label: 'Blocked', canDone: false };
	}
	if (isUserOwned(card.row.owner)) {
		return { section: 'important', state: 'ready', label: 'Ready for you', canDone: true };
	}
	return { section: 'important', state: 'waiting', label: 'To do', canDone: false };
}

export function boardCardToDuetTask(
	card: HomeBoardCard,
	now: number,
	enrichment: {
		modelLabel?: string;
		steps?: DuetTaskStep[];
		messages?: DuetTaskMessage[];
	}
): DuetTaskItem {
	const mapped = boardCardState(card);
	const { row, project } = card;
	const ago = shortTime(row.updatedAt, now);
	const modelStatus = row.state === 'running' ? 'running' : 'planned';
	const modelLabel = formatTaskModelMeta(row.model, modelStatus) ?? enrichment.modelLabel;
	const metaParts = [project, row.computer].filter(Boolean).join(' · ');
	return {
		id: row.itemId,
		taskVersion: row.updatedAt,
		project,
		title: row.title,
		summary: row.now ?? (project ? `Project: ${project}` : 'Tracked task.'),
		scope: project.trim().toLowerCase() === 'personal' ? 'personal' : 'work',
		section: mapped.section,
		state: mapped.state,
		stateLabel: mapped.label,
		modelLabel,
		nextStep: row.now ?? (metaParts || mapped.label),
		timeLabel: ago,
		updatedLabel: ago ? `Updated ${ago} ago` : mapped.label,
		canDone: mapped.canDone,
		steps: enrichment.steps,
		messages: enrichment.messages
	};
}

export function replyPairToDuetTask(pair: DuetReplyPair): DuetTaskItem {
	const isDraft = pair.draft.status === 'draft';
	const { from, channel, at, text } = pair.task.received;
	return {
		id: pair.task.id,
		title: pair.task.title,
		summary: text,
		scope: pair.area,
		section: isDraft ? 'important' : 'resolved',
		state: isDraft ? 'ready' : 'done',
		stateLabel: isDraft ? 'Ready for you' : 'Done',
		nextStep: isDraft ? `From ${from} · ${channel}` : 'Reply sent',
		timeLabel: at,
		updatedLabel: isDraft ? `From ${from}` : 'Completed',
		canDone: isDraft,
		messages: [
			{ id: `${pair.task.id}-received`, sender: 'agent', author: from, text, time: at },
			{
				id: `${pair.task.id}-draft`,
				sender: 'user',
				author: pair.task.agent.label,
				text: pair.draft.message.body,
				time: isDraft ? 'Draft' : 'Sent'
			}
		]
	};
}
