// @harness-uid u_qw7hofbasq
import type { ProjectCommitBuildContext } from './partCommitBuild.types';
import type { ExplorerResult } from '$reports/lib/projects-sessions/hub-home/ProjectsFactory';
import type { ReadHomeProject } from './hubHomeView.types';
import type { TaskPreferences } from '$reports/lib/projects-sessions/hub-home/SettingsFactory';
import type { Snippet } from 'svelte';
import type { HomeChatReceipt } from '../../../lib/projects-sessions/hub-home/hubHome.types';
import type { HomeView, OpenHomeSection, SendHomeChat } from './hubHomeView.types';
import type { HubPageId } from './hubPagesShell.types';
import type { HomeOutgoingDraft } from './hubHomeOutgoingDraft.types';
import type { HubScope, HubArea } from '$reports/lib/projects-sessions/hub-home/hubScope.types';
import type {
	AddAgentChannelInput,
	AddAgentToolInput,
	CreatePersonalAgentInput
} from './personalAgents.types';
import type { NewReminderInput } from '$reports/lib/projects-sessions/hub-home/hubCalendarModel.types';

export interface PersonalWorkspaceAgent {
	id: string;
	name: string;
	kind: 'person' | 'agent';
	scope: HubArea;
	instructions?: string;
	follows: string[];
	tools: string[];
	channels: string[];
}

export interface PersonalWorkspaceDraftHistory {
	at: string;
	kind: 'created' | 'edited' | 'sent' | 'discarded' | 'failed';
	text?: string;
}

export interface PersonalWorkspaceDraft {
	id: string;
	revision: number;
	agentId: string;
	channel: string;
	to: string;
	body: string;
	originalBody: string;
	status: 'draft' | 'sent' | 'discarded' | 'failed';
	editedByUser: boolean;
	replyTaskId: string | null;
	failureReason: string | null;
	receipt: { at: string; mock?: boolean; editedByUser: boolean; url?: string } | null;
	history: PersonalWorkspaceDraftHistory[];
}

export interface PersonalWorkspaceReplyTask {
	id: string;
	title: string;
	agentId: string;
	column: 'todo' | 'done';
	draftId: string;
	senderName?: string;
	receivedAt?: string;
	receivedBody?: string;
}

export interface PersonalWorkspaceReminder {
	id: string;
	title: string;
	dueAt: string;
	scope: HubArea;
	context?: string;
}

export interface PersonalWorkspaceCalendarItem {
	id: string;
	title: string;
	startsAt: string;
	scope: HubArea;
	context?: string;
}

export interface PersonalWorkspaceChess {
	agentId: string;
	/** Safe static image URL (or data:image URI) for the current position. */
	imageUrl?: string;
	alt?: string;
	caption?: string;
	/** Optional legacy FEN used to render a static SVG picture when imageUrl is omitted. */
	fen?: string;
	lastMove?: { from?: string; to: string; san: string };
}

export interface PersonalChatMessage {
	id: string;
	agentId: string;
	from: 'agent' | 'you';
	text: string;
	at: string;
}

export interface PersonalWorkspaceSnapshot {
	mock: boolean;
	scope: HubScope;
	agents: PersonalWorkspaceAgent[];
	drafts: PersonalWorkspaceDraft[];
	replyTasks: PersonalWorkspaceReplyTask[];
	reminders: PersonalWorkspaceReminder[];
	calendarItems: PersonalWorkspaceCalendarItem[];
	chess: PersonalWorkspaceChess | null;
	messages?: PersonalChatMessage[];
}

export interface PersonalWorkspaceActions {
	setScope: (scope: HubScope) => Promise<void>;
	createAgent: (input: CreatePersonalAgentInput) => Promise<void>;
	addTool: (agentId: string, input: AddAgentToolInput) => Promise<void>;
	addChannel: (agentId: string, input: AddAgentChannelInput) => Promise<void>;
	removeChannel: (agentId: string, channelId: string) => Promise<void>;
	sendChat: (agentId: string, text: string) => Promise<void>;
	editDraft: (id: string, revision: number, body: string) => Promise<void>;
	sendDraft: (id: string, revision: number) => Promise<void>;
	discardDraft: (id: string, revision: number) => Promise<void>;
	createReminder?: (input: NewReminderInput) => Promise<void>;
}

export interface PairedReplyItem {
	draft: HomeOutgoingDraft;
	area: HubArea;
	agentName: string;
	task: PersonalWorkspaceReplyTask;
}

/** Device-local task preference storage; the page wires it to the settings factory. */
export interface TaskPreferenceStore {
	read: (account?: string) => TaskPreferences;
	save: (account: string | undefined, next: TaskPreferences) => boolean;
}

export interface PersonalWorkspaceProps {
	view: HomeView;
	taskPreferences: TaskPreferenceStore;
	readProject?: ReadHomeProject;
	readExplorer?: () => Promise<ExplorerResult>;
	commitBuild?: ProjectCommitBuildContext;
	commitBuildFetch?: typeof fetch;
	personal?: PersonalWorkspaceSnapshot | null;
	actions: PersonalWorkspaceActions;
	open: OpenHomeSection;
	send: SendHomeChat;
	receipt: (id: string) => Promise<HomeChatReceipt>;
	initialPage?: HubPageId;
	accountName?: string;
	accountId?: string;
	accountPanel?: Snippet;
	/** Extra Settings sections (notifications, linked computers) supplied by the host app. */
	settingsPanel?: Snippet;
	onOpenVault?: () => void;
	vaultPending?: number;
	vaultError?: string;
	plansLoading?: boolean;
	onRetryPlans?: () => void;
	/** Replaces one page's body, such as with a harness-built page; the shell stays. */
	pageHeaders?: readonly HubPageId[];
	pageOverrides?: Partial<Record<HubPageId, Snippet<[HubPageContext]>>>;
}

export interface HubPageContext {
	scope: HubScope;
	preferences: TaskPreferences;
}
