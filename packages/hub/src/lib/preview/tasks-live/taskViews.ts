import { taskPictures, type PictureReader } from './taskPictures';
import type {
	Checked,
	HomeTasksBoardRead,
	HomeTaskDetailRead,
	LinkedRead
} from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import type {
	HomeTaskCard,
	HomeTaskColumn
} from '$reports/lib/projects-sessions/hub-home/homeTaskCards.types';
import type { HomeOpenAsk } from '$reports/lib/projects-sessions/hub-home/hubHome.types';

export type StatusResolver = (status: HomeTaskCard['row']['status']) => string;
export type ReadError = Exclude<LinkedRead<never>['state'], 'ready'>;
type Ready<T> = Extract<LinkedRead<T>, { state: 'ready' }>;
export const pageSize = 20;

function taskView(
	card: HomeTaskCard,
	resolve: StatusResolver,
	client: PictureReader = {},
	current = () => false
) {
	const { row, project, column, kind, rest, held, unknownStatus } = card;
	const { itemId: id, title, owner, computer, now, startedAt, updatedAt } = row;
	return {
		...taskPictures(card, client, current),
		...(!held && column !== 'done' && card.nextStep && { nextStep: card.nextStep.text }),
		...(!held && card.draftRecipient && { draftRecipient: card.draftRecipient }),
		id,
		title,
		project,
		column,
		kind,
		rest,
		held,
		unknownStatus,
		owner,
		computer,
		now,
		startedAt,
		updatedAt,
		status: resolve(row.status)
	};
}

function visibleAsk(card: HomeTaskCard, ask: HomeOpenAsk | null | undefined) {
	return !card.held && ask?.itemId === card.row.itemId ? ask : undefined;
}

interface Column {
	column: HomeTaskColumn;
	cards: ReturnType<typeof taskView>[];
	/** Next source position, including duplicates and rows the reader discarded. */
	offset: number;
	total: number;
}

function quality(partial: boolean, unreadable: number, count: number) {
	if (unreadable && !count) return 'unreadable' as const;
	return partial || unreadable ? ('partial' as const) : ('ready' as const);
}

export function emptyBoard() {
	return {
		columns: [] as Column[],
		tasks: [] as Column['cards'],
		asks: [] as HomeOpenAsk[],
		unreadable: 0,
		sampleMode: false
	};
}

export function boardView(
	read: Ready<Checked<HomeTasksBoardRead>>,
	resolve: StatusResolver,
	previous: ReturnType<typeof emptyBoard> & { state?: string },
	source: { client: PictureReader; current: () => boolean }
) {
	const { value, linked, answered } = read;
	const seen = new Set(previous.tasks.map((task) => task.id));
	const asks = [...previous.asks];
	const columns = [...previous.columns];
	for (const part of value.columns) {
		const { column, offset, total } = part;
		const index = columns.findIndex((c) => c.column === column);
		const cards = [...(columns[index]?.cards ?? [])];
		for (const card of part.cards) {
			if (seen.has(card.row.itemId)) continue;
			seen.add(card.row.itemId);
			cards.push(taskView(card, resolve, source.client, source.current));
			const ask = visibleAsk(card, card.ask);
			if (ask) asks.push(ask);
		}
		columns[index < 0 ? columns.length : index] = {
			column,
			cards,
			total,
			offset: Math.min(offset + pageSize, total)
		};
	}
	const tasks = columns.flatMap((c) => c.cards);
	const unreadable = previous.unreadable + value.unreadable;
	const state = quality(
		answered < linked || previous.state === 'partial',
		unreadable,
		tasks.length
	);
	return {
		columns,
		tasks,
		asks,
		unreadable,
		state,
		readAt: value.readAt,
		stale: false,
		loadError: null,
		sampleMode: false
	};
}

function detailProps(card: ReturnType<typeof taskView>, latestNote: string | null) {
	return {
		title: card.title,
		project: card.project,
		status: card.status,
		agent: card.owner ?? undefined,
		currentWork: card.now ?? undefined,
		startedAt: card.startedAt,
		latestNote
	};
}

function visibleDraft(task: HomeTaskDetailRead['task']) {
	return task?.draft && !task.card.held ? { draft: task.draft } : {};
}

export function detailView(read: Ready<HomeTaskDetailRead>, resolve: StatusResolver) {
	const {
		value: { task, readAt },
		answered,
		linked
	} = read;
	const notes = [...(task?.notes ?? [])].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
	const card = task && taskView(task.card, resolve);
	const props = card && detailProps(card, notes[0]?.text ?? null);
	const ask = task && visibleAsk(task.card, task.ask);
	return {
		state: quality(answered < linked, 0, notes.length),
		...visibleDraft(task),
		readAt,
		props,
		notes,
		ask,
		card,
		stale: false,
		loadError: null
	};
}

export function failed<T extends { readAt: string | null }>(error: ReadError, last: T) {
	return { ...last, state: error, loadError: error, stale: last.readAt !== null };
}
