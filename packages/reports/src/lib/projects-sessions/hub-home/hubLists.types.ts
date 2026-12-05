// @harness-uid u_hl52projbc
import type { HubScope } from './hubScope.types';

export type HubListArea = 'work' | 'personal';
export type HubListReminderPreset = 'at-due' | 'evening-before' | 'none';
export interface HubListDue {
	dueAt: string;
	reminder: HubListReminderPreset;
	reminderAt: string | null;
	snoozedUntil?: string | null;
}
export interface HubListActorRef {
	kind: 'owner' | 'member' | 'agent';
	id: string;
	name: string;
}
export interface HubListMember {
	actorId: string;
	email?: string;
	name?: string;
	role: 'owner' | 'editor' | 'viewer';
	addedAt: string;
	revokedAt?: string | null;
}
export interface HubListSharingMeta {
	mode: 'private' | 'shared-e2e';
	keyId: string | null;
	keyEpoch: number;
	cipherSuite: 'xchacha20-poly1305' | 'aes-256-gcm' | null;
	envelopeVersion?: number;
}
export interface HubListItem {
	id: string;
	text: string;
	done: boolean;
	order: number;
	createdAt: string;
	createdBy: HubListActorRef;
	doneAt?: string | null;
	doneBy?: HubListActorRef | null;
	isNewForOwner?: boolean;
}
export interface HubList {
	id: string;
	name: string;
	area: HubListArea;
	ownerId: string;
	members: HubListMember[];
	sharing: HubListSharingMeta;
	showOnHome: boolean;
	homeOrder: number;
	due: HubListDue | null;
	allowedAgentIds: string[];
	items: HubListItem[];
	createdAt: string;
	updatedAt: string;
	lastChangeText: string;
	allDoneAt: string | null;
	deletedAt?: string | null;
}
export interface HubListChatReceipt {
	id: string;
	agentId: string;
	agentName: string;
	listId: string;
	listName: string;
	area?: HubListArea;
	kind: 'added-items' | 'created-list' | 'ticked-item';
	itemIds: string[];
	itemTexts: string[];
	createdAt: string;
	undone: boolean;
}
export interface HubListsSnapshot {
	mock: boolean;
	revision: number;
	nowIso: string;
	lists: HubList[];
	receipts: HubListChatReceipt[];
}
export interface HubListCreateInput {
	name: string;
	area: HubListArea;
	showOnHome: boolean;
	due: HubListDue | null;
	allowedAgentIds: string[];
}
export type HubListMetaAction =
	| ({ action: 'create-list' } & HubListCreateInput)
	| { action: 'update-list'; listId: string; name?: string; area?: HubListArea }
	| { action: 'delete-list'; listId: string }
	| { action: 'restore-list'; list: HubList }
	| { action: 'set-home'; listId: string; showOnHome: boolean }
	| { action: 'set-due'; listId: string; due: HubListDue | null }
	| { action: 'set-agents'; listId: string; allowedAgentIds: string[] }
	| { action: 'mark-seen'; listId: string }
	| {
			action: 'agent-create-list';
			name: string;
			area: HubListArea;
			agentId: string;
			agentName: string;
			texts?: string[];
	  }
	| { action: 'undo-agent-receipt'; receiptId: string };
export type HubListItemAction =
	| { action: 'add-items'; listId: string; texts: string[] }
	| { action: 'toggle-item'; listId: string; itemId: string; done?: boolean }
	| { action: 'edit-item'; listId: string; itemId: string; text: string }
	| { action: 'reorder-item'; listId: string; itemId: string; toIndex: number }
	| { action: 'delete-item'; listId: string; itemId: string }
	| { action: 'restore-item'; listId: string; item: HubListItem }
	| { action: 'clear-done'; listId: string }
	| { action: 'restore-done'; listId: string; items: HubListItem[] }
	| {
			action: 'agent-add-items';
			listId: string;
			agentId: string;
			agentName: string;
			texts: string[];
	  }
	| {
			action: 'agent-tick-item';
			listId: string;
			itemId: string;
			agentId: string;
			agentName: string;
	  };
export type HubListAction = HubListMetaAction | HubListItemAction;
export type HubListWireMutation = HubListAction & { expectedRevision?: number };
export interface HomeListsSource {
	read(): Promise<HubListsSnapshot>;
	write(payload: HubListWireMutation): Promise<HubListsSnapshot>;
}
export interface HubListTextSegment {
	kind: 'text' | 'link';
	text: string;
	href?: string;
}
export interface HubListsSummary {
	totalLists: number;
	onHomeCount: number;
	itemsLeft: number;
	label: string;
}
export interface HubListProgress {
	done: number;
	total: number;
	remaining: number;
	percent: number;
	allDone: boolean;
	label: string;
	shortLabel: string;
}
export interface HubListDueChip {
	label: string;
	tone: 'now' | 'ok' | 'today' | 'neutral';
}
export interface HubListAgentOption {
	id: string;
	name: string;
	area: HubListArea;
}
export type HubListResult = Promise<HubListsSnapshot | null>;
export interface HubListsActions {
	createList(input: HubListCreateInput): HubListResult;
	updateList(listId: string, patch: { name?: string; area?: HubListArea }): HubListResult;
	deleteList(listId: string): HubListResult;
	restoreList(list: HubList): HubListResult;
	setHome(listId: string, showOnHome: boolean): HubListResult;
	setDue(listId: string, due: HubListDue | null): HubListResult;
	setAgents(listId: string, allowedAgentIds: string[]): HubListResult;
	markSeen(listId: string): HubListResult;
	addItems(listId: string, texts: string[]): HubListResult;
	toggleItem(listId: string, itemId: string, done?: boolean): HubListResult;
	editItem(listId: string, itemId: string, text: string): HubListResult;
	reorderItem(listId: string, itemId: string, toIndex: number): HubListResult;
	deleteItem(listId: string, itemId: string): HubListResult;
	restoreItem(listId: string, item: HubListItem): HubListResult;
	clearDone(listId: string): HubListResult;
	restoreDone(listId: string, items: HubListItem[]): HubListResult;
	agentAddItems(input: {
		listId: string;
		agentId: string;
		agentName: string;
		texts: string[];
	}): HubListResult;
	agentTickItem(input: {
		listId: string;
		itemId: string;
		agentId: string;
		agentName: string;
	}): HubListResult;
	agentCreateList(input: {
		name: string;
		area: HubListArea;
		agentId: string;
		agentName: string;
		texts?: string[];
	}): HubListResult;
	undoAgentReceipt(receiptId: string): HubListResult;
}
export interface HubListApplyOptions {
	nowIso: string;
	ownerId?: string;
	idFactory?: () => string;
}
export interface ReduceContext {
	nowIso: string;
	ownerId: string;
	nextId: (prefix: string) => string;
}
export type ActionReducer<A extends HubListAction = HubListAction> = (
	s: HubListsSnapshot,
	a: A,
	c: ReduceContext
) => HubListsSnapshot;
export type HubListScope = HubScope;
