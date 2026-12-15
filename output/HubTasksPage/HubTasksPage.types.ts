import type { HomeOpenAsk } from '../../packages/reports/src/lib/projects-sessions/hub-home/hubHome.types';
import type { HomeTaskColumn } from '../../packages/reports/src/lib/projects-sessions/hub-home/homeTaskCards.types';

export type Ask = HomeOpenAsk;
export type Column = HomeTaskColumn;
export type Phase = 'pending' | 'sending' | 'refused' | 'unconfirmed' | 'sent';
export interface Task {
	draftRecipient?: string;
	nextStep?: string;
	pictures?: { count: number; read(index: number): Promise<string | null> };
	id: string;
	title: string;
	project: string;
	column: Column;
	status: string;
	kind: string;
	rest?: 'parked' | 'snoozed' | 'queued';
	owner: string | null;
	computer: string | null;
	now: string | null;
	startedAt: string | null;
	updatedAt: string;
	held?: true;
	unknownStatus?: true;
}
export interface Lane {
	column: Column;
	cards: Task[];
	offset: number;
	total: number;
}
interface Read {
	state: string;
	readAt: string | null;
	stale: boolean;
	loadError: string | null;
}
/** A scoped createTasksLive instance. Its owner replaces it when session or scope changes. */
export interface TasksLive {
 canComplete?(id:string):boolean;
 complete?(id:string,action:'done'|'undo'):Promise<{status:'closed'|'reopened'|'uncertain'|'refused';open?:number}>;
	readonly board?: Read & { columns: Lane[]; asks: Ask[]; unreadable: number };
	readonly current?: Read & { draft?: { recipient: string; body: string }; card: Task | null; notes: { at: string; text: string }[] };
	refresh(): Promise<void>;
	more(column: Column): Promise<void>;
	detail(id: string): Promise<void>;
	answers: {
		submit(ask: Ask, choice: number | string): Promise<void>;
		get(id: string): { phase: Phase; text: string; option?: number } | undefined;
		confirm(id: string): Promise<void>;
		cancel(id: string): void;
		retry(id: string): Promise<void>;
	};
}
export interface Review {
	ask: Ask;
	choice: number | string;
	phase: Phase;
	retry?: 'unconfirmed' | 'refused';
}

export interface BoardProps {
	columns: Lane[];
	tasks: Task[];
	asks: Ask[];
	loading: boolean;
	loadError: string | null;
	unreadable: number;
	sampleMode: false;
	cardPhases: Record<string, Phase>;
	pendingAnswer: { itemId: string; label: string; text: string; option?: number } | null;
	showMore: (column: Column) => void;
	selectTab: (column: Column) => void;
	onRetry: () => void;
	openDrawer: (id: string, focusFreeText?: boolean) => void;
	submitAnswer: (id: string, index: number) => void;
	closeDrawer: () => void;
	drawerKeydown: (event: KeyboardEvent) => void;
	undo: (id: string) => void;
}
