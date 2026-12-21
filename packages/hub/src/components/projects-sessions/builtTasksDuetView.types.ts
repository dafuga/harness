import type { personalTaskSession } from '../../lib/factories/TasksFactory';
import type { HomeBoardCard } from '$reports/lib/projects-sessions/hub-home/homeBoard.types';
import type { HomeLiveOverview } from '$reports/lib/projects-sessions/hub-home/homeLive.types';
import type {
	HomeAgent,
	HomeAskConfirm,
	HomeChatReceipt,
	HomeOpenAsk,
	HomePastDue,
	HomePlan,
	HomeRun,
	SendHomeChat
} from '$reports/lib/projects-sessions/hub-home/hubHome.types';
import type { HubArea, HubScope } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
import type { HomeOutgoingDraft } from '$reports/components/projects-sessions/hub-home/hubHomeOutgoingDraft.types';
import type { HubReplyTask } from '$reports/components/projects-sessions/hub-home/hubReplyTasks.types';
import type {
	DuetTaskItem,
	DuetTaskMessage,
	DuetTaskStep
} from '../../built/components/tasks-duet/duetTasks.types';

export interface TaskModelSourceCard {
	itemId?: string | null;
	model?: string | null;
	state?: string | null;
}

export interface DuetReplyPair {
	task: HubReplyTask;
	draft: HomeOutgoingDraft;
	area: HubArea;
}

export type DuetBoardCardInput = TaskModelSourceCard | HomeBoardCard;

export interface ModelEntry {
	model: string;
	status: 'running' | 'planned';
}

export interface EnrichmentLookups {
	models: Map<string, ModelEntry>;
	steps: Map<string, DuetTaskStep[]>;
	messages: Map<string, DuetTaskMessage[]>;
}

export interface BuiltTasksDuetInput {
	scope?: HubScope;
	openAsks: HomeOpenAsk[];
	pastDue: HomePastDue[];
	schedule: HomeRun[] | null;
	now: number;
	agents?: HomeAgent[] | null;
	plans?: HomePlan[] | null;
	liveOverview?: HomeLiveOverview | null;
	boardCards?: ReadonlyArray<DuetBoardCardInput> | null;
	replyPairs?: ReadonlyArray<DuetReplyPair> | null;
}

export interface HubBuiltTasksDuetProps {
	openAsks: HomeOpenAsk[];
	pastDue: HomePastDue[];
	schedule: HomeRun[] | null;
	agents?: HomeAgent[] | null;
	plans?: HomePlan[] | null;
	liveOverview?: HomeLiveOverview | null;
	boardCards?: ReadonlyArray<DuetBoardCardInput> | null;
	replyPairs?: ReadonlyArray<DuetReplyPair> | null;
	scope: HubScope;
	now: number;
	send: SendHomeChat;
	/** Stable per signed-in account and connection. Replace on reconnect, unset on disconnect. */
	personalTasks?: (input: Record<string, unknown>) => Promise<unknown>;
	/** Opens the private-task session over `personalTasks`; wired by the page. */
	openPersonalTasks?: typeof personalTaskSession;
	createTask?: (request: { scope: HubArea; text: string }) => Promise<boolean>;
	receipt?: (id: string) => Promise<HomeChatReceipt>;
	splitWorkPersonal?: boolean;
	layout?: 'board' | 'list';
}

export interface PendingTaskChoice {
	task: DuetTaskItem;
	optionNumber: number;
	label: string;
	snapshot: string;
	kind: HomeAskConfirm;
}
