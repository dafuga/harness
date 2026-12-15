import type { PictureReader } from './taskPictures';
import { executeReadTasksBoardLinked } from '../../../../../../output/built-factories/ReadTasksBoardLinked/steps/read-tasks-board-linked/read-tasks-board-linked';
import { executeReadTaskDetailLinked } from '../../../../../../output/built-factories/ReadTaskDetailLinked/steps/read-task-detail-linked/read-task-detail-linked';
import type { LinkedReadsService } from '../../../services/networking-security/LinkedReadsService';
import type { HomeTaskColumn } from '$reports/lib/projects-sessions/hub-home/homeTaskCards.types';
import type { LinkedRead } from '$reports/lib/projects-sessions/hub-home/homeReads.types';
import {
	boardView,
	detailView,
	emptyBoard,
	failed,
	pageSize,
	type StatusResolver
} from './taskViews';
import { createAnswers } from './answers';

export type TasksClient = PictureReader &
	Pick<LinkedReadsService, 'tasksBoard' | 'taskDetail' | 'openAsks' | 'send'>;
export type { StatusResolver, ReadError } from './taskViews';

async function attempt<T>(read: () => Promise<LinkedRead<T>>): Promise<LinkedRead<T>> {
	try {
		return await read();
	} catch {
		return { state: 'no-answer' };
	}
}

function boardSession(client: TasksClient, resolve: StatusResolver) {
	let generation = 0;
	let loading = false;
	const paging = new Set<HomeTaskColumn>();
	const empty = { ...emptyBoard(), readAt: null };
	type Board = ReturnType<typeof boardView>;
	let good: Board | undefined;
	let board: Board | ReturnType<typeof failed<Board | typeof empty>> | undefined;
	const source = (version: number) => ({
		client,
		current: () => version === generation && !board?.stale
	});
	async function refresh() {
		const version = ++generation;
		paging.clear();
		loading = true;
		const read = await attempt(() => executeReadTasksBoardLinked(undefined, client));
		if (version !== generation) return;
		loading = false;
		if (read.state !== 'ready') {
			board = failed(read.state, good ?? empty);
			return;
		}
		board = good = boardView(read, resolve, emptyBoard(), source(version));
	}
	async function more(column: HomeTaskColumn) {
		const part = good?.columns.find((c) => c.column === column);
		if (loading || paging.has(column) || !part || part.offset >= part.total) return;
		const version = generation;
		paging.add(column);
		const page = { column, offset: part.offset, limit: pageSize };
		const read = await attempt(() => executeReadTasksBoardLinked(page, client));
		if (version !== generation || !good) return;
		paging.delete(column);
		if (read.state !== 'ready') {
			board = failed(read.state, good);
			return;
		}
		board = good = boardView(read, resolve, good, source(version));
	}
	return {
		refresh,
		more,
		get board() {
			return board;
		},
		clear() {
			generation++;
			paging.clear();
			board = good = undefined;
		}
	};
}

function detailSession(client: TasksClient, resolve: StatusResolver) {
	let revision = 0;
	let selected: string | undefined;
	const empty = { readAt: null, props: null, notes: [], ask: null, card: null };
	type Detail = ReturnType<typeof detailView>;
	let current: Detail | ReturnType<typeof failed<Detail | typeof empty>> | undefined;
	let good: Detail | undefined;
	async function detail(itemId: string) {
		const version = ++revision;
		if (selected !== itemId) current = good = undefined;
		selected = itemId;
		const read = await attempt(() => executeReadTaskDetailLinked(itemId, client));
		if (version !== revision) return;
		if (read.state !== 'ready') {
			current = failed(read.state, good ?? empty);
			return;
		}
		const task = read.value.task;
		if (task && task.card.row.itemId !== itemId) {
			current = failed('tracker-unreadable', empty);
			good = undefined;
			return;
		}
		current = good = detailView(read, resolve);
	}
	return {
		detail,
		get current() {
			return current;
		},
		clear() {
			revision++;
			selected = undefined;
			current = good = undefined;
		}
	};
}

/** One instance per signed-in session. The caller owns the shared connection. */
export function createTasksLive(
	client: TasksClient,
	resolve: StatusResolver,
	newId = (): string => crypto.randomUUID()
) {
	const pages = boardSession(client, resolve);
	const answers = createAnswers(client, newId);
	let active = true;
	const details = detailSession(client, resolve);

	return {
		answers,
		async detail(itemId: string) {
			if (active) await details.detail(itemId);
		},
		get board() {
			return pages.board;
		},
		get current() {
			return details.current;
		},
		async refresh() {
			if (active) await pages.refresh();
		},
		async more(column: HomeTaskColumn) {
			if (active) await pages.more(column);
		},
		signOut() {
			active = false;
			client.clearTaskPictures?.();
			details.clear();
			pages.clear();
			answers.clear();
		}
	};
}
