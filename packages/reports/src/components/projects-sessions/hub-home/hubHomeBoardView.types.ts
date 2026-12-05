// @harness-uid u_ycw5bvew23
import type { Component } from 'svelte';
import type { HomeBoardCard } from '$reports/lib/projects-sessions/hub-home/homeBoard.types';
import type {
	HomeChatReceipt,
	HomeOpenAsk
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';

import type { HomeView, OpenHomeSection, SendHomeChat } from './hubHomeView.types';

/**
 * The columns Home draws. The Mac still sends one 'blocked' column; here it is split into the
 * open questions only Daniel can answer and the work that waits on something else.
 */
export type BoardColumnId = 'needs' | 'todo' | 'progress' | 'waiting' | 'done';

/** A card in its drawn column, with its open question when it has one. */
export type BoardViewCard = Omit<HomeBoardCard, 'column'> & {
	column: BoardColumnId;
	ask?: HomeOpenAsk;
};

export interface BoardFilter {
	/** Empty for every project. */
	project: string;
	search: string;
}

export interface BoardViewColumn {
	id: BoardColumnId;
	label: string;
	cards: BoardViewCard[];
	total: number;
}

export interface BoardView {
	columns: BoardViewColumn[];
	/** Projects with unfinished work, busiest first. */
	projects: { name: string; total: number }[];
	open: number;
	/** The linked Mac sends no full board: To do lists only queued work, Done only today's. */
	partial: boolean;
	unlistedOpen: number;
}

export interface BoardToolbar {
	board: BoardView;
	project: string;
	search: string;
	selectProject: (project: string) => void;
	searchTasks: (query: string) => void;
	newTask: (trigger: HTMLElement) => void;
}

export interface TasksBoardControls {
	toolbar: Component<BoardToolbar>;
	tag: Component<{ label: string; tone: 'success' }>;
}

export interface BoardProps {
	view: HomeView;
	open: OpenHomeSection;
	send: SendHomeChat;
	receipt: (id: string) => Promise<HomeChatReceipt>;
}
